"use client";

import { useRef } from "react";
import Swal from "sweetalert2";
import { LuFilePlus2 } from "react-icons/lu";

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  allowExtraQuestion?: boolean;
};

export function CreateDefaultFormButton({
  action,
  allowExtraQuestion = false,
}: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const submitConfirmedRef = useRef(false);

  const handleSubmit: NonNullable<React.ComponentProps<"form">["onSubmit"]> =
    async (event) => {
      if (submitConfirmedRef.current) {
        submitConfirmedRef.current = false;
        return;
      }

      event.preventDefault();

      const result = await Swal.fire({
        title: "Crear formulario base",
        text: "Se creara un formulario base en este workspace.",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Si, crear",
        cancelButtonText: "Cancelar",
        background: "#FFFFFF",
        color: "#000000",
        confirmButtonColor: "#FF5C35",
      });

      if (!result.isConfirmed) {
        return;
      }

      submitConfirmedRef.current = true;
      formRef.current?.requestSubmit();
    };

  return (
    <form ref={formRef} action={action} onSubmit={handleSubmit} className="mt-5">
      {allowExtraQuestion && (
        <label className="mb-4 block space-y-2">
          <span className="block text-sm font-medium text-[#171717]">
            Pregunta extra (opcional)
          </span>
          <textarea
            name="extraQuestionTitle"
            rows={3}
            className="min-h-24 w-full rounded-md border border-[#FF5C35]/35 bg-white px-3 py-3 text-base text-[#171717] outline-none focus:border-[#FF5C35] focus:outline-2 focus:outline-offset-2 focus:outline-[#FF5C35]"
          />
          <span className="block text-sm leading-5 text-[#595954]">
            Se agregará como una pregunta obligatoria de texto largo.
          </span>
        </label>
      )}
      <button
        type="submit"
        className="inline-flex items-center justify-center cursor-pointer gap-2 rounded-lg bg-[#FF5C35] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
      >
        <LuFilePlus2 className="size-4" />
        Crear formulario base ahora
      </button>
    </form>
  );
}