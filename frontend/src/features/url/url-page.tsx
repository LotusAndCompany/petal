import { toolPage, twoColumn, toolCard, toolbarRow } from "@/shared/layout-classes";
import { useState } from "react";
import { Effect } from "effect";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { FormField } from "@/shared/components/form-field";
import { SelectControl } from "@/shared/components/select-control";
import { toast } from "@/shared/components/ui/toast";
import { runUiEffect } from "@/shared/effect";
import type { UrlMode, UrlScope } from "@/shared/bridge/types";
import { Area, Heading, OutputMessage, text, useOperation } from "@/shared/tool-page";
import type { ToolPageProps } from "@/shared/types";

export function UrlPage({ locale, run }: ToolPageProps) {
    const { busy, error, execute, setError } = useOperation(run);
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [scope, setScope] = useState<UrlScope>("component");
    const convert = (mode: UrlMode) =>
        Effect.gen(function* () {
            const result = yield* execute("convertUrl", { text: input, mode, scope });
            if (result) yield* Effect.sync(() => setOutput(result.output));
        });
    const copy = () =>
        execute("copyToClipboard", { text: output }).pipe(
            Effect.tap((result) =>
                Effect.sync(() => {
                    if (result?.copied)
                        toast.add({
                            title: text(
                                locale,
                                "Copied to clipboard.",
                                "クリップボードにコピーしました。",
                            ),
                            type: "success",
                        });
                }),
            ),
        );
    return (
        <div className={toolPage}>
            <Heading title={text(locale, "URL Encode / Decode", "URLエンコード / デコード")} />
            <div className={[twoColumn, "items-start"].join(" ")}>
                <Card className={toolCard}>
                    <CardHeader className={[toolbarRow, "items-end min-h-[56px] mb-0"].join(" ")}>
                        <FormField
                            className="flex-[0_0_170px]"
                            label={text(locale, "Scope", "対象")}
                            nativeLabel={false}
                        >
                            <SelectControl
                                value={scope}
                                onValueChange={setScope}
                                options={[
                                    {
                                        value: "component",
                                        label: text(locale, "Component", "コンポーネント"),
                                    },
                                    {
                                        value: "url",
                                        label: text(locale, "Full URL", "URL全体"),
                                    },
                                ]}
                            />
                        </FormField>
                        <Button onClick={() => runUiEffect(convert("encode"))} disabled={busy}>
                            {text(locale, "Encode", "エンコード")}
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => runUiEffect(convert("decode"))}
                            disabled={busy}
                        >
                            {text(locale, "Decode", "デコード")}
                        </Button>
                    </CardHeader>
                    <CardContent>
                        <Area
                            label={text(locale, "Input", "入力")}
                            value={input}
                            onChange={setInput}
                            placeholder="https://example.com/a%20b?q=%E6%97%A5%E6%9C%AC"
                        />
                    </CardContent>
                </Card>
                <Card
                    role="region"
                    aria-label={text(locale, "Output", "出力")}
                    className={toolCard}
                >
                    <CardHeader className={[toolbarRow, "items-end min-h-[56px] mb-0"].join(" ")}>
                        <CardTitle>{text(locale, "Output", "出力")}</CardTitle>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setInput(output);
                                setOutput("");
                            }}
                            disabled={!output || busy}
                        >
                            {text(locale, "Use as input", "入力を置き換える")}
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => runUiEffect(copy())}
                            disabled={!output || busy}
                        >
                            {text(locale, "Copy output", "出力をコピー")}
                        </Button>
                    </CardHeader>
                    <CardContent>
                        <Area label={text(locale, "Output", "出力")} value={output} readOnly />
                    </CardContent>
                </Card>
            </div>
            <OutputMessage locale={locale} error={error} onDismiss={() => setError("")} />
        </div>
    );
}
