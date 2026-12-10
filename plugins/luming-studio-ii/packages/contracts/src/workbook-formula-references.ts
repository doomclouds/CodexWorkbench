const formulaTokens =
  /"(?:""|[^"])*(?:"|$)|'((?:''|[^'])*)'(?=![$A-Za-z0-9])|(?<![#_.\p{L}\p{N}\p{M}])([\p{L}\p{N}\p{M}_.]+)(?=![$A-Za-z0-9])/gu;

export function renameFormulaSheetReferences(
  formula: string,
  renamedSheets: ReadonlyMap<string, string>,
): string {
  if (!renamedSheets.size) {
    return formula;
  }

  return formula.replace(
    formulaTokens,
    (token: string, quoted: string | undefined, plain: string | undefined) => {
      const referencedName = quoted?.replace(/''/gu, "'") ?? plain;
      const renamed = referencedName && renamedSheets.get(referencedName.toLowerCase());
      return renamed ? "'" + renamed.replace(/'/gu, "''") + "'" : token;
    },
  );
}
