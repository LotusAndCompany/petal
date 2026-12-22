import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { OperationInput } from "@/shared/bridge/types";
import { createOperationRunner } from "@/test/operation-runner";
import { UrlPage } from "./url-page";

describe("UrlPage", () => {
    it("encodes and decodes text with the selected scope", async () => {
        const conversions: OperationInput<"convertUrl">[] = [];
        const run = createOperationRunner({
            convertUrl: (input) => {
                conversions.push(input);
                return {
                    output: input.mode === "encode" ? "a%20b%2Fc" : "a b/c",
                };
            },
        });

        render(<UrlPage locale="en" run={run} />);
        const input = screen.getByRole("textbox", { name: "Input" });
        fireEvent.change(input, { target: { value: "a b/c" } });
        fireEvent.click(screen.getByRole("button", { name: "Encode" }));

        const output = screen.getByRole("textbox", { name: "Output" }) as HTMLTextAreaElement;
        await waitFor(() => expect(output.value).toBe("a%20b%2Fc"));
        expect(conversions[0]).toEqual({ text: "a b/c", mode: "encode", scope: "component" });

        const scope = screen.getByRole("combobox", { name: "Scope" });
        fireEvent.click(scope);
        const fullUrl = await screen.findByRole("option", { name: "Full URL" });
        fireEvent.pointerDown(fullUrl, { pointerType: "mouse" });
        fireEvent.click(fullUrl, { detail: 1 });
        await waitFor(() => expect(scope.textContent).toContain("Full URL"));

        fireEvent.click(screen.getByRole("button", { name: "Decode" }));
        await waitFor(() =>
            expect(conversions[1]).toEqual({ text: "a b/c", mode: "decode", scope: "url" }),
        );
    });

    it("replaces the input with the current output", async () => {
        const run = createOperationRunner({
            convertUrl: () => ({ output: "encoded" }),
        });

        render(<UrlPage locale="en" run={run} />);
        const input = screen.getByRole("textbox", { name: "Input" }) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: "raw" } });
        fireEvent.click(screen.getByRole("button", { name: "Encode" }));
        const output = screen.getByRole("textbox", { name: "Output" }) as HTMLTextAreaElement;
        await waitFor(() => expect(output.value).toBe("encoded"));

        fireEvent.click(screen.getByRole("button", { name: "Use as input" }));
        expect(input.value).toBe("encoded");
        expect(output.value).toBe("");
    });
});
