import type { Metadata } from "next";
import Link from "next/link";
import { LuArrowLeft } from "react-icons/lu";
import { AdminFormResponsesTable } from "@/features/admin/workspaces/components/AdminFormResponsesTable";
import { WorkspacePageHeader } from "@/features/admin/workspaces/components/WorkspacePageHeader";
import { getAdminFormResponses } from "@/features/admin/workspaces/services/admin-form-responses.service";
import { WORKSPACE_PAGE_SIZES } from "@/features/admin/workspaces/utils/workspace-view";
import { WorkspaceFormResponsesStats } from "@/features/typeform/components/responses/WorkspaceFormResponsesStats";
import Pagination from "@/shared/components/Pagination";

export const metadata: Metadata = {
  title: "Respuestas del formulario",
  robots: { index: false, follow: false },
};

type Props = {
  params: Promise<{ workspaceId: string; formId: string }>;
  searchParams: Promise<{ page?: string | string[]; pageSize?: string | string[] }>;
};

export default async function AdminFormResponsesPage({ params, searchParams }: Props) {
  const { workspaceId, formId } = await params;
  const { workspace, form, totalParticipants, selectedWinnersCount, isFixturePreview, page } =
    await getAdminFormResponses(workspaceId, formId, await searchParams);
  const backHref = `/admin/workspaces/${encodeURIComponent(workspace.id)}`;

  return (
    <div className="min-w-0 space-y-6">
      <Link href={backHref} className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm text-[#595954] underline-offset-4 hover:text-[#A53318] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF5C35]">
        <LuArrowLeft aria-hidden="true" className="size-4 shrink-0" />
        Volver al workspace
      </Link>
      <WorkspacePageHeader
        title={form.title?.trim() || "Formulario sin título"}
        radio={workspace}
        description={<><p>{workspace.name} · Respuestas</p><p>Consulta de solo lectura. No modifica participantes ni ganadores.</p></>}
      />

      {isFixturePreview && (
        <p role="status" className="rounded-md border border-[#FF5C35]/30 bg-[#FFF8F5] p-4 text-sm leading-6 text-[#A53318]">
          Vista previa con respuestas sintéticas. No se muestran los ganadores de producción.
        </p>
      )}

      <WorkspaceFormResponsesStats totalParticipants={totalParticipants} selectedWinnersCount={selectedWinnersCount} />

      <section aria-labelledby="admin-participants-title" className="min-w-0 space-y-4">
        <div>
          <h2 id="admin-participants-title" className="text-base font-semibold text-[#171717]">Participantes del formulario</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[#595954]">
            Se conserva la primera participación por correo y los ganadores guardados aparecen primero.
            Los nombres, correos y respuestas personales permanecen protegidos, también para el superadmin.
          </p>
        </div>
        {page.totalItems > 0 ? (
          <>
            <AdminFormResponsesTable participants={page.items} />
            <Pagination
              currentPage={page.currentPage}
              totalPages={page.totalPages}
              totalItems={page.totalItems}
              itemsPerPage={page.itemsPerPage}
              itemLabel="participantes y ganadores guardados"
              showPageSizeSelector
              pageSizeOptions={[...WORKSPACE_PAGE_SIZES]}
            />
          </>
        ) : (
          <div className="rounded-md border border-[#E5E5E5] bg-white px-5 py-8">
            <h3 className="font-medium text-[#171717]">Aún no hay participantes</h3>
            <p className="mt-2 text-sm leading-6 text-[#595954]">Cuando alguien complete el formulario, su participación aparecerá aquí.</p>
          </div>
        )}
      </section>
    </div>
  );
}