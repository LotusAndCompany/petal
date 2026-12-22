# URL Encode / Decode

Encode text for use in URLs and decode percent-encoded text in Petal.

## Accessing the Tool

1. Launch Petal
2. Click **URL Encode / Decode** in the sidebar

## Interface

- **Scope**: Choose how much text is encoded
  - **Component**: Encode for a query value or path segment. All reserved
    characters, including `/`, `?`, `&`, `=`, and `+`, are encoded
  - **Full URL**: Keep URL delimiters such as `:`, `/`, `?`, `&`, `=`, and `#`
    while encoding spaces and non-ASCII characters
- **Input**: Enter the text to encode or decode
- **Encode**: Percent-encode the input using the selected scope
- **Decode**: Decode percent-encoded input
- **Output**: The converted result
- **Use as input**: Move the result into the input field and clear the output
- **Copy output**: Copy the result to the clipboard

## How to Use

1. Select **Component** or **Full URL** from **Scope**
2. Enter or paste text in **Input**
3. Click **Encode** or **Decode**
4. Review **Output**, then copy it or use it as the next input

**Example: Decode a query value**

1. Select **Component**
2. Enter `%E6%97%A5%E6%9C%AC%E8%AA%9E%20name%3Dvalue` in **Input**
3. Click **Decode**
4. **Output** shows `日本語 name=value`

## Notes

- Encoded output uses uppercase hexadecimal digits such as `%20`
- Decoding accepts uppercase and lowercase hexadecimal digits
- Invalid percent escapes and percent-encoded bytes that are not valid UTF-8
  show an error message and leave the previous output unchanged
- Scope affects encoding. Decoding always converts valid percent escapes; `+`
  is kept as `+` and is not treated as a space

## Related Documentation

- [Overview](overview.md) - Application overview
- [Quick Start](../getting-started/quick-start.md) - Getting started guide
