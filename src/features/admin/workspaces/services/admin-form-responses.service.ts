import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/requireSuperAdmin";
import { getAdminWorkspace } from "./admin-workspace-detail.service";
import { parseWorkspacePage, parseWorkspacePageSize } from "../utils/workspace-view";
import { loadFormResponses } from "@/features/typeform/services/load-form-responses";
import { usesTypeformResponseFixtures } from "@/features/typeform/services/typeform-fixture-mode";
import {
  formBelongsToWorkspace,
  getTypeformForm,
  getTypeformResponseParticipantEmail,
  getTypeformWorkspace,
  isTypeformNotFoundError,
  mapMaskedTypeformResponses,
  resolveWorkspaceTypeformId,
  type TypeformResponseItem,
} from "@/features/typeform/services/typeform.service";
import {
  getWinnerCandidateProfiles,
  maskWinnerCandidateProfile,
} from "@/features/typeform/components/responses/winner-selection/utils";

export type AdminResponseParticipant = {
  number: number;
  region: string | null;
  city: string | null;
  selected: boolean;
  missingResponse: boolean;
};

function submittedTime(response: TypeformResponseItem) {
  const timestamp = Date.parse(response.submitted_at ?? response.landed_at ?? "");
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

export async function getAdminFormResponses(
  workspaceId: string,
  formId: string,
  query: { page?: unknown; pageSize?: unknown } = {},
) {
  // Autorizar antes de cualquier lectura, también al invocar el servicio sin página/layout.
  await requireSuperAdmin();
  const workspace = await getAdminWorkspace(workspaceId);
  if (!workspace) notFound();

  const { form, remoteWorkspace } = await (async () => {
    try {
      const resolvedId = await resolveWorkspaceTypeformId(workspace.typeformId);
      const remoteWorkspace = await getTypeformWorkspace(resolvedId);
      const form = await getTypeformForm(formId);
      return { form, remoteWorkspace };
    } catch (error) {
      if (isTypeformNotFoundError(error)) notFound();
      throw error;
    }
  })();

  if (!formBelongsToWorkspace(form, remoteWorkspace.id)) notFound();
  const localForm = await prisma.form.findUnique({
    where: { typeformId: form.id },
    select: { id: true, workspaceId: true },
  });
  if (localForm && localForm.workspaceId !== workspace.id) notFound();

  const isFixturePreview = usesTypeformResponseFixtures(form.id);
  const [responses, winners] = await Promise.all([
    loadFormResponses(form.id),
    localForm && !isFixturePreview ? prisma.formWinner.findMany({
      where: { formId: localForm.id, workspaceId: workspace.id },
      select: { responseToken: true },
    }) : Promise.resolve([]),
  ]);
  const winnerTokens = new Set(winners.map((winner) => winner.responseToken));
  const responseTokens = new Set(responses.map((response) => response.token));
  const seenTokens = new Set<string>();
  const seenEmails = new Set<string>();
  const ordered = [...responses].sort((a, b) => submittedTime(a) - submittedTime(b) || a.token.localeCompare(b.token));
  const participants = ordered.filter((response) => {
    if (seenTokens.has(response.token)) return false;
    seenTokens.add(response.token);
    const email = getTypeformResponseParticipantEmail(response);
    if (email && seenEmails.has(email)) return false;
    if (email) seenEmails.add(email);
    return true;
  });
  const participantNumbers = new Map(participants.map((response, index) => [response.token, index + 1]));
  // Conservar ganadores deduplicados y huérfanos, sin dar acceso a su identidad.
  const candidates = ordered.filter((response) => participantNumbers.has(response.token) || winnerTokens.has(response.token));
  const profiles = getWinnerCandidateProfiles(form, candidates, mapMaskedTypeformResponses);
  let nextParticipantNumber = participants.length + 1;
  const rows: AdminResponseParticipant[] = candidates.map((response) => {
    const profile = maskWinnerCandidateProfile(profiles.get(response.token) ?? {});
    return {
      number: participantNumbers.get(response.token) ?? nextParticipantNumber++,
      region: profile.region ?? null,
      city: profile.city ?? null,
      selected: winnerTokens.has(response.token),
      missingResponse: false,
    };
  });
  const missingWinners = [...winnerTokens].filter((token) => !responseTokens.has(token)).sort();
  rows.push(...missingWinners.map((_, index) => ({
    number: nextParticipantNumber + index,
    region: null,
    city: null,
    selected: true,
    missingResponse: true,
  })));
  rows.sort((a, b) => Number(b.selected) - Number(a.selected) || a.number - b.number);

  const itemsPerPage = parseWorkspacePageSize(query.pageSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / itemsPerPage));
  const currentPage = Math.min(parseWorkspacePage(query.page), totalPages);

  // DTO explícito: nunca devolver respuestas crudas, tokens, correos ni hidden.
  return {
    workspace,
    form: { id: form.id, title: form.title },
    totalParticipants: participants.length,
    selectedWinnersCount: winnerTokens.size,
    isFixturePreview,
    page: {
      items: rows.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage),
      totalItems: rows.length,
      totalPages,
      currentPage,
      itemsPerPage,
    },
  };
}