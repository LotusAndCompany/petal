use crate::Failure;
use base64::{
    alphabet,
    engine::{general_purpose, DecodePaddingMode, GeneralPurpose},
    Engine,
};
use serde::{de::IgnoredAny, Serialize};
use serde_json::Value;

const JWT_BASE64: GeneralPurpose = GeneralPurpose::new(
    &alphabet::URL_SAFE,
    general_purpose::NO_PAD.with_decode_padding_mode(DecodePaddingMode::Indifferent),
);
const MAX_PART_BYTES: usize = 1024 * 1024;
const MAX_JSON_DEPTH: usize = 127;

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
enum Part {
    Decoded { json: String },
    InvalidBase64,
    InvalidJson,
    TooLarge,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
enum Token<'a> {
    Empty,
    InvalidStructure,
    Decoded {
        header: Part,
        payload: Part,
        signature: &'a str,
    },
}

/// Inspect the two JSON segments. The signature is returned as input text.
pub fn decode_jwt(input: &str) -> Result<Value, Failure> {
    let input = input.trim();
    let mut segments = input.split('.');
    let token = match (
        segments.next(),
        segments.next(),
        segments.next(),
        segments.next(),
    ) {
        _ if input.is_empty() => Token::Empty,
        (Some(header), Some(payload), signature, None)
            if !header.is_empty() && !payload.is_empty() =>
        {
            Token::Decoded {
                header: decode_part(header),
                payload: decode_part(payload),
                signature: signature.unwrap_or_default(),
            }
        }
        _ => Token::InvalidStructure,
    };
    serde_json::to_value(token)
        .map_err(|_| Failure::new("INTERNAL_ERROR", "Could not return the decoded JWT."))
}

fn decode_part(segment: &str) -> Part {
    let Ok(bytes) = JWT_BASE64.decode(segment) else {
        return Part::InvalidBase64;
    };
    let Ok(source) = std::str::from_utf8(&bytes) else {
        return Part::InvalidJson;
    };
    match format_source(source) {
        Ok(json) => Part::Decoded { json },
        Err(part) => part,
    }
}

// Validate the syntax without constructing a serde_json::Value, which can interpret
// an object's first key as the arbitrary-precision number marker. Copy each original
// token verbatim so keys, duplicate keys, string escapes and numeric spelling survive.
fn format_source(source: &str) -> Result<String, Part> {
    if !source.trim_start().starts_with(['{', '['])
        || serde_json::from_str::<IgnoredAny>(source).is_err()
    {
        return Err(Part::InvalidJson);
    }
    let bytes = source.as_bytes();
    let mut output = PartWriter::default();
    let mut position = 0;
    let mut depth = 0;
    let mut previous = None;

    while position < bytes.len() {
        let byte = bytes[position];
        if byte.is_ascii_whitespace() {
            position += 1;
            continue;
        }
        let after_opening = matches!(previous, Some(b'{' | b'['));
        if matches!(byte, b'}' | b']') {
            depth -= 1;
            if !after_opening {
                output.newline(depth)?;
            }
        } else if after_opening {
            output.newline(depth)?;
        }

        let start = position;
        match byte {
            b'{' | b'[' => {
                depth += 1;
                if depth > MAX_JSON_DEPTH {
                    return Err(Part::InvalidJson);
                }
                position += 1;
            }
            b'"' => {
                position = string_end(bytes, position).ok_or(Part::InvalidJson)?;
                // IgnoredAny checks the escape syntax but can accept unpaired Unicode
                // surrogates. Keep the strict string validation of the old decoder.
                if serde_json::from_str::<String>(&source[start..position]).is_err() {
                    return Err(Part::InvalidJson);
                }
            }
            b'}' | b']' | b',' | b':' => position += 1,
            _ => {
                // Syntax was already validated. A number or literal ends at whitespace
                // or the surrounding structural delimiter.
                position += 1;
                while position < bytes.len()
                    && !bytes[position].is_ascii_whitespace()
                    && !matches!(bytes[position], b',' | b']' | b'}')
                {
                    position += 1;
                }
            }
        }
        output.append(&source[start..position])?;
        match byte {
            b':' => output.append(" ")?,
            b',' => output.newline(depth)?,
            _ => {}
        }
        previous = Some(byte);
    }
    Ok(output.0)
}

fn string_end(bytes: &[u8], start: usize) -> Option<usize> {
    let mut position = start + 1;
    while position < bytes.len() {
        match bytes[position] {
            b'"' => return Some(position + 1),
            b'\\' => position += 2,
            _ => position += 1,
        }
    }
    None
}

#[derive(Default)]
struct PartWriter(String);

impl PartWriter {
    fn append(&mut self, text: &str) -> Result<(), Part> {
        if text.len() > MAX_PART_BYTES - self.0.len() {
            return Err(Part::TooLarge);
        }
        self.0.push_str(text);
        Ok(())
    }

    fn newline(&mut self, depth: usize) -> Result<(), Part> {
        let spaces = depth * 4;
        if spaces + 1 > MAX_PART_BYTES - self.0.len() {
            return Err(Part::TooLarge);
        }
        self.0.push('\n');
        self.0.extend(std::iter::repeat_n(' ', spaces));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn decodes_padded_and_unpadded_parts_and_leaves_signature_intact() {
        let result = decode_jwt(" \neyJhIjoxfQ==.eyJiIjoyfQ.<raw  signature> \t").unwrap();
        assert_eq!(
            result,
            json!({
                "status": "decoded",
                "header": {"status": "decoded", "json": "{\n    \"a\": 1\n}"},
                "payload": {"status": "decoded", "json": "{\n    \"b\": 2\n}"},
                "signature": "<raw  signature>"
            })
        );
        for token in ["e30.e30", "e30.e30."] {
            assert_eq!(decode_jwt(token).unwrap()["signature"], "");
        }
    }

    #[test]
    fn distinguishes_empty_input_from_invalid_segments() {
        assert_eq!(decode_jwt(" \n ").unwrap(), json!({"status":"empty"}));
        for token in ["broken", ".e30", "e30.", "e30.e30.sig.extra", "a.b.c.d.e"] {
            assert_eq!(
                decode_jwt(token).unwrap(),
                json!({"status":"invalidStructure"}),
                "{token}"
            );
        }
    }

    #[test]
    fn distinguishes_part_errors_and_preserves_the_other_part() {
        let result = decode_jwt("!!!.W10.???").unwrap();
        assert_eq!(result["header"]["status"], "invalidBase64");
        assert_eq!(result["payload"]["json"], "[]");
        assert_eq!(result["signature"], "???");

        for bad_payload in ["bm90LWpzb24", "dHJ1ZQ"] {
            let result = decode_jwt(&format!("e30.{bad_payload}.sig")).unwrap();
            assert_eq!(result["header"]["json"], "{}");
            assert_eq!(result["payload"]["status"], "invalidJson");
        }
    }

    #[test]
    fn preserves_large_numbers_and_limits_expanded_output() {
        let payload = JWT_BASE64.encode(br#"{"sub":90071992547409931234}"#);
        let result = decode_jwt(&format!("e30.{payload}")).unwrap();
        assert!(result["payload"]["json"]
            .as_str()
            .unwrap()
            .contains("90071992547409931234"));

        let expanded = format!("[{}0]", "0,".repeat(MAX_PART_BYTES / 6));
        let result = decode_jwt(&format!("e30.{}", JWT_BASE64.encode(expanded))).unwrap();
        assert_eq!(result["header"]["json"], "{}");
        assert_eq!(result["payload"]["status"], "tooLarge");
    }

    #[test]
    fn preserves_private_number_keys_and_original_json_tokens() {
        let input = r#"{"metadata":{"$serde_json::private::Number":"123"},"another":{"$serde_json::private::Number":"not a number"},"duplicate":1,"duplicate":2,"number":-0.0e+10,"escaped":"a \"quote\" and \\ \u96ea","list":[{},[],true,null]}"#;
        let segment = JWT_BASE64.encode(input);
        let result = decode_jwt(&format!("{segment}.{segment}.sig")).unwrap();
        let expected = r#"{
    "metadata": {
        "$serde_json::private::Number": "123"
    },
    "another": {
        "$serde_json::private::Number": "not a number"
    },
    "duplicate": 1,
    "duplicate": 2,
    "number": -0.0e+10,
    "escaped": "a \"quote\" and \\ \u96ea",
    "list": [
        {},
        [],
        true,
        null
    ]
}"#;
        for key in ["header", "payload"] {
            assert_eq!(result[key]["status"], "decoded");
            assert_eq!(result[key]["json"], expected);
        }
        assert_eq!(result["signature"], "sig");

        let marker = JWT_BASE64.encode(r#"{"$serde_json::private::Number":"123"}"#);
        let root = decode_jwt(&format!("{marker}.{marker}")).unwrap();
        for key in ["header", "payload"] {
            assert_eq!(root[key]["status"], "decoded");
            assert_eq!(
                root[key]["json"],
                "{\n    \"$serde_json::private::Number\": \"123\"\n}"
            );
        }
    }

    #[test]
    fn still_rejects_invalid_json_and_excessive_nesting() {
        for input in [
            r#"{"bad":"\uD800"}"#,
            r#"{"\uD800":1}"#,
            r#"{"n":01}"#,
            r#"{"n":1,}"#,
            r#"{} true"#,
        ] {
            let result = decode_jwt(&format!("e30.{}", JWT_BASE64.encode(input))).unwrap();
            assert_eq!(result["payload"]["status"], "invalidJson", "{input}");
            assert_eq!(result["header"]["json"], "{}");
        }
        let invalid_utf8 = JWT_BASE64.encode([b'{', b'"', 0xff, b'"', b':', b'0', b'}']);
        assert_eq!(
            decode_jwt(&format!("e30.{invalid_utf8}")).unwrap()["payload"]["status"],
            "invalidJson"
        );
        for depth in [MAX_JSON_DEPTH, MAX_JSON_DEPTH + 1] {
            let nested = format!("{}0{}", "[".repeat(depth), "]".repeat(depth));
            let result = decode_jwt(&format!("e30.{}", JWT_BASE64.encode(nested))).unwrap();
            assert_eq!(
                result["payload"]["status"],
                if depth == MAX_JSON_DEPTH {
                    "decoded"
                } else {
                    "invalidJson"
                }
            );
        }
    }
}
