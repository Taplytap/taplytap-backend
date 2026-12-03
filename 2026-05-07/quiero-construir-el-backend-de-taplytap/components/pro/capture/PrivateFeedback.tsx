"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { postCapture, readText } from "./captureApi";
import { StarIcon } from "./icons";

const RATING_ERROR = "Elige una calificación del 1 al 5.";
const SEND_ERROR = "No pudimos enviar tu comentario. Intenta de nuevo.";

// Calificación y comentario privados para el negocio. Opcional e independiente del botón de Google.
export function PrivateFeedback({ code, contactId }: { code: string; contactId: string }) {
  const id = useId();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (rating < 1) {
      setError(RATING_ERROR);
      return;
    }
    setSending(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const { status, data } = await postCapture(code, "feedback", { contactId, rating, message }, controller.signal);
    if (controller.signal.aborted) return;
    setSending(false);
    if (status === 200 && data?.ok === true) setSent(true);
    else setError(readText(data?.error) ?? SEND_ERROR);
  }

  if (sent) {
    return (
      <p role="status" className="tt-subir rounded-2xl bg-[var(--tt-cascara)] px-4 py-4 text-[15px] font-medium leading-[1.45] text-tinta">
        Gracias por contarnos. Tu comentario llegó directo al negocio.
      </p>
    );
  }

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-4">
      <fieldset>
        <legend className="text-[13px] font-medium text-humo">¿Cómo estuvo tu visita?</legend>
        <div className="mt-2 flex gap-1">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={rating === value}
              aria-label={value === 1 ? "1 estrella" : `${value} estrellas`}
              onClick={() => { setRating(value); setError(null); }}
              className={`grid h-12 w-12 place-items-center rounded-full transition-[transform,opacity] duration-300 ease-rebote active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tinta ${
                value <= rating ? "text-tinta" : "text-[#C9C9C4]"
              }`}
            >
              <StarIcon filled={value <= rating} />
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor={`${id}-mensaje`} className="block text-[13px] font-medium text-humo">
          ¿Algo que quieras decirnos en privado?
        </label>
        <textarea
          id={`${id}-mensaje`}
          name="message"
          rows={3}
          maxLength={1200}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className="mt-2 block min-h-[112px] w-full resize-none appearance-none rounded-2xl bg-papel px-4 py-3.5 text-[16px] leading-[1.45] text-tinta outline-none shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] transition-shadow duration-300 ease-suave focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)]"
        />
      </div>
      {error ? (
        <p role="alert" className="tt-subir rounded-2xl bg-[rgba(200,50,30,.08)] px-4 py-3 text-[14px] font-medium leading-[1.4] text-[#C8321E]">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={sending}
        className="inline-flex h-12 items-center justify-center rounded-full bg-papel px-6 text-[15px] font-semibold text-tinta shadow-[inset_0_0_0_1.5px_var(--tt-tinta)] transition-[transform,opacity] duration-300 ease-suave active:scale-[.98] disabled:cursor-wait disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta"
      >
        {sending ? "Enviando…" : "Enviar comentario"}
      </button>
    </form>
  );
}
