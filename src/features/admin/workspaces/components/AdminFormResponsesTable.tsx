import type { AdminResponseParticipant } from "../services/admin-form-responses.service";

export function AdminFormResponsesTable({ participants }: { participants: AdminResponseParticipant[] }) {
  return (
    <div
      role="region"
      aria-label="Participantes del formulario"
      tabIndex={0}
      className="relative overflow-x-auto rounded-md border border-[#E5E5E5] bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C35]"
    >
      <table className="w-full min-w-150 text-left text-sm leading-5 text-[#171717]">
        <caption className="sr-only">Consulta de participantes y ganadores guardados, sin datos personales</caption>
        <thead className="border-b border-[#E5E5E5] bg-[#FAFAF9] text-[#595954]">
          <tr>
            {["Participante", "Región", "Comuna / ciudad", "Estado"].map((title) => (
              <th key={title} scope="col" className="px-4 py-3 font-medium">{title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {participants.map((participant) => (
            <tr key={participant.number} className="border-b border-[#E8E8E6] last:border-0">
              <th scope="row" className="px-4 py-4 align-top font-medium tabular-nums">
                {participant.missingResponse ? "Participante no disponible" : `#${participant.number}`}
              </th>
              <td className="max-w-64 px-4 py-4 align-top wrap-anywhere">{participant.region ?? "Sin región informada"}</td>
              <td className="max-w-64 px-4 py-4 align-top wrap-anywhere">{participant.city ?? "Sin comuna informada"}</td>
              <td className="px-4 py-4 align-top">
                <span className={participant.selected ? "font-medium text-[#A53318]" : "text-[#595954]"}>
                  {participant.selected ? "Ganador guardado" : "Participante"}
                </span>
                {participant.missingResponse && <p className="mt-1 text-xs text-[#595954]">Su respuesta ya no está disponible en Typeform.</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}