import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { OperationRunner, OperationOutput } from "@/shared/bridge/types";
import { createOperationRunner } from "@/test/operation-runner";
import { JwtPage } from "./jwt-page";

function result(signature: string): OperationOutput<"decodeJwt"> {
    return {
        status: "decoded",
        header: { status: "decoded", json: '{\n    "alg": "HS256"\n}' },
        payload: { status: "invalidBase64" },
        signature,
    };
}

describe("JWT Decoder", () => {
    it("debounces decoding, keeps both valid parts visible, and localizes the part error", async () => {
        const decode = vi.fn<() => OperationOutput<"decodeJwt">>(() => result("<raw  signature>"));
        const run = createOperationRunner({ decodeJwt: decode });
        const view = render(<JwtPage locale="en" run={run} />);
        const input = screen.getByRole("textbox", { name: "Encoded JWT" });
        fireEvent.change(input, { target: { value: "e30." } });
        fireEvent.change(input, { target: { value: "e30.!!!.<raw  signature>" } });
        expect(decode).not.toHaveBeenCalled();

        const header = screen.getByRole("region", { name: "Header" });
        await within(header).findByText('"HS256"');
        expect(decode).toHaveBeenCalledExactlyOnceWith({ token: "e30.!!!.<raw  signature>" });
        const payload = screen.getByRole("region", { name: "Payload" });
        const partError = within(payload).getByRole("status");
        expect(partError.textContent).toBe("Failed to Base64URL-decode");
        expect(partError.classList.contains("text-card-foreground")).toBe(true);
        const signature = screen.getByRole("textbox", { name: "Signature" }) as HTMLTextAreaElement;
        signature.select();
        expect(signature.value.slice(signature.selectionStart, signature.selectionEnd)).toBe(
            "<raw  signature>",
        );

        view.rerender(<JwtPage locale="ja" run={run} />);
        expect(screen.getByText("Base64URLデコードに失敗しました")).toBeTruthy();
        expect(decode).toHaveBeenCalledTimes(1);

        fireEvent.change(screen.getByRole("textbox", { name: "エンコード済みJWT" }), {
            target: { value: "  " },
        });
        expect(screen.queryByRole("textbox", { name: "署名" })).toBeNull();
        expect(screen.getAllByText("データなし")).toHaveLength(3);
    });

    it("shows and dismisses a localized operation error without clearing the input", async () => {
        const run = createOperationRunner({ decodeJwt: () => ({ status: "invalidStructure" }) });
        const view = render(<JwtPage locale="en" run={run} />);
        const input = screen.getByRole("textbox", { name: "Encoded JWT" }) as HTMLTextAreaElement;
        fireEvent.change(input, { target: { value: "broken" } });
        const alert = await screen.findByRole("alert");
        expect(within(alert).getByText("Operation failed")).toBeTruthy();
        expect(within(alert).getByText("Invalid JWT structure.", { exact: false })).toBeTruthy();

        view.rerender(<JwtPage locale="ja" run={run} />);
        expect(within(alert).getByText("処理に失敗しました")).toBeTruthy();
        fireEvent.click(within(alert).getByRole("button", { name: "閉じる" }));
        expect(screen.queryByRole("alert")).toBeNull();
        expect(input.value).toBe("broken");
    });

    it("discards an in-flight response after the token is replaced", async () => {
        const decode = vi
            .fn<() => OperationOutput<"decodeJwt">>()
            .mockReturnValueOnce(result("old"))
            .mockReturnValue({ status: "invalidStructure" });
        const runner = createOperationRunner({ decodeJwt: decode });
        const { promise: pending, resolve: finishFirst } = Promise.withResolvers<void>();
        const run: OperationRunner = (name, input) => {
            const effect = runner(name, input);
            return decode.mock.calls.length === 1
                ? Effect.promise(() => pending).pipe(Effect.andThen(effect))
                : effect;
        };
        render(<JwtPage locale="en" run={run} />);
        const input = screen.getByRole("textbox", { name: "Encoded JWT" });
        fireEvent.change(input, { target: { value: "e30.!!!.old" } });
        await waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
        fireEvent.change(input, { target: { value: "broken" } });
        await screen.findByText("Invalid JWT structure.", { exact: false });

        await act(async () => finishFirst());
        expect(screen.getByText("Invalid JWT structure.", { exact: false })).toBeTruthy();
        expect(screen.queryByRole("textbox", { name: "Signature" })).toBeNull();
        expect(screen.getAllByText("No data")).toHaveLength(3);
    });
});
