"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getWorkspaceAccessContext } from "@/features/admin/workspaces/services/workspace-access";
import {
  getWorkspaceTemplateFormTypeformId,
  supportsAdditionalLongTextQuestion,
} from "../../../../config/radio-workspaces";
import { createDefaultTypeformFormForWorkspace } from "@/features/typeform/services/typeform.service";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/features/admin/audit/services/audit-log.service";
import { getWorkspaceFormsListPath } from "@/features/typeform/utils/form-redirect";
import { parseExtraLongTextQuestionTitle } from "@/features/typeform/utils/extra-long-text-question";

export async function createDefaultFormForWorkspaceAction(
  workspaceId: string,
  formData: FormData,
) {
  const { user, workspace, canCreateForms } = await getWorkspaceAccessContext(workspaceId);

  if (!canCreateForms) {
    notFound();
  }

  const extraQuestion = parseExtraLongTextQuestionTitle(
    formData,
    supportsAdditionalLongTextQuestion(workspace),
  );

  if (!extraQuestion.ok) {
    throw new Error(extraQuestion.message);
  }

  const baseFormId = getWorkspaceTemplateFormTypeformId(workspace);

  if (!baseFormId) {
    throw new Error(
      `El workspace ${workspace.name} no tiene una plantilla Typeform configurada.`,
    );
  }

  const duplicated = await createDefaultTypeformFormForWorkspace({
    baseFormId,
    workspaceTypeformId: workspace.typeformId,
    title: `Formulario base - ${workspace.name}`,
    ...(extraQuestion.title
      ? { extraQuestionTitle: extraQuestion.title }
      : {}),
  });

  await prisma.form.upsert({
    where: {
      typeformId: duplicated.createdForm.id,
    },
    create: {
      title: duplicated.createdForm.title ?? `Formulario base - ${workspace.name}`,
      description: `Formulario base inicial para ${workspace.name}`,
      typeformId: duplicated.createdForm.id,
      selfUrl: duplicated.createdForm.self?.href ?? null,
      workspaceId: workspace.id,
    },
    update: {
      title: duplicated.createdForm.title ?? `Formulario base - ${workspace.name}`,
      description: `Formulario base inicial para ${workspace.name}`,
      selfUrl: duplicated.createdForm.self?.href ?? null,
      workspaceId: workspace.id,
    },
  });

  await createAuditLog({
    action: "FORM_CLONED",
    actor: user,
    target: { type: "form", id: duplicated.createdForm.id },
    context: {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      formId: duplicated.createdForm.id,
      metadata: { sourceFormId: baseFormId },
    },
  });

  revalidatePath(`/workspaces/${workspace.id}/forms`);
  revalidatePath(`/workspaces/${workspace.id}/forms/new`);
  revalidatePath(`/admin/workspaces/${workspace.typeformId}`);

  redirect(getWorkspaceFormsListPath(workspace.id));
}
