export const rockAndPopWorkspaceTemplate = {
  typeformId: "414850",
  templateFormTypeformId: "AKtuIDDK",
  name: "ROCK & POP",
  accountId: "local",
} as const;

export const radioWorkspaceTemplates = [
  {
    typeformId: "1530584",
    templateFormTypeformId: "vvKVCLO5",
    name: "CONCIERTO",
    accountId: "local",
  },
  {
    typeformId: "416594",
    templateFormTypeformId: "ACJWBsMI",
    name: "LOS40",
    accountId: "local",
  },

  {
    typeformId: "371901",
    templateFormTypeformId: "r1aIO4Xh",
    name: "FUTURO",
    accountId: "local",
  },
  {
    typeformId: "2828888",
    templateFormTypeformId: "yuXGlh4N",
    name: "ADN",
    accountId: "local",
  },
  {
    typeformId: "282794",
    templateFormTypeformId: "FqchWVxU",
    name: "FMDOS",
    accountId: "local",
  },
  {
    typeformId: "866034",
    templateFormTypeformId: "E9T1RItE",
    name: "ACTIVA",
    accountId: "local",
  },
  {
    typeformId: "4110099",
    templateFormTypeformId: "l5cL82so",
    name: "CORAZÓN",
    accountId: "local",
  },
  {
    typeformId: "390974",
    templateFormTypeformId: "Id8OdFJO",
    name: "PUDAHUEL",
    accountId: "local",
  },
  {
    typeformId: "2979562",
    templateFormTypeformId: "cQ5BsMcs",
    name: "IMAGINA",
    accountId: "local",
  },
  rockAndPopWorkspaceTemplate,
] as const;

export function supportsAdditionalLongTextQuestion(workspace: {
  typeformId?: string | null;
  templateFormTypeformId?: string | null;
}) {
  return (
    workspace.typeformId?.trim() === rockAndPopWorkspaceTemplate.typeformId ||
    workspace.templateFormTypeformId?.trim() ===
      rockAndPopWorkspaceTemplate.templateFormTypeformId
  );
}

export function getWorkspaceTemplateFormTypeformId(workspace: {
  typeformId?: string | null;
  templateFormTypeformId?: string | null;
}) {
  const typeformId = workspace.typeformId?.trim();
  const radioTemplateId = radioWorkspaceTemplates.find(
    (radio) => radio.typeformId === typeformId,
  )?.templateFormTypeformId;

  if (radioTemplateId) {
    return radioTemplateId;
  }

  return workspace.templateFormTypeformId?.trim() || null;
}

export const radioWorkspaces = radioWorkspaceTemplates.map((workspace) => ({
  typeformId: workspace.typeformId,
  templateFormTypeformId: workspace.templateFormTypeformId,
  name: workspace.name,
  accountId: workspace.accountId,
}));

export const templateFormOptions = radioWorkspaceTemplates.map((workspace) => ({
  label: workspace.name,
  typeformId: workspace.typeformId,
  value: workspace.templateFormTypeformId,
}));
