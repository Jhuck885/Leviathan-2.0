import { selectOmTemplate } from "./src/lib/om-template-select.ts";
import { emptySectionOverrides } from "./src/lib/om-section-overrides.ts";
import { buildOmDocumentHtml } from "./src/lib/om-document-html.ts";
import { emptyCover } from "./src/lib/om-front-matter.ts";
import { builderEditState, hideSectionsEdit, zipBuilderEdit } from "./src/lib/om-builder-edits.ts";
import { ftxOmTemplate } from "./src/lib/om-template.ts";

function secs(html: string) {
  return [...html.matchAll(/data-sec="([^"]+)"/g)].map(m => m[1]).filter(s => /^1(\.|$)/.test(s));
}

function run(label: string, projectType: string, extra: Record<string, string> = {}, forceFixed?: any) {
  const ctx: any = { documentNumber: `MCI-${projectType}-9999997-OMM-REV0`, projectType, docType: "OMM", ...extra };
  const tpl = forceFixed ? { ...selectOmTemplate(projectType, ctx), fixed: forceFixed } : selectOmTemplate(projectType, ctx);
  // when forceFixed, still use select for hide ids from forceFixed
  const fixed = forceFixed || tpl.fixed;
  const hideIds = fixed.filter(([, , n]: any) => n === "1.5" || n === "1.6").map(([id]: any) => id);
  const realTpl = selectOmTemplate(projectType, ctx);
  const e = hideSectionsEdit(realTpl, builderEditState({}, {}), hideIds.length ? hideIds : []);
  // if forcing mismatched fixed, hide on forced
  const e2 = forceFixed
    ? hideSectionsEdit({ ...realTpl, fixed: forceFixed, parentHeadings: ftxOmTemplate().parentHeadings } as any, builderEditState({}, {}), hideIds)
    : e;
  const customs = zipBuilderEdit({}, e2, fixed);
  const fields: Record<string, string> = {};
  fixed.forEach(([id]: any) => { fields[id] = "Body"; });
  const html = buildOmDocumentHtml({
    ctx, cover: emptyCover(), revisionRows: [], fields, fixed,
    customSections: customs, mediaMap: {},
    sectionOverrides: { ...emptySectionOverrides(), numbers: e2.numbers, hidden: e2.hidden },
  } as never);
  const s = secs(html);
  console.log(label, "parent1.5", s.includes("1.5"), "kids", s.includes("1.5.1"), "chain", s.filter(x => x === "1.4" || x.startsWith("1.5")).join(" → "));
}

console.log("SHA", process.env.REF);
run("FB", "FB");
run("TRT-ro", "TRT", { wetTemplateId: "ro-template" });
run("TRT-plh", "TRT", { wetTemplateId: "plh-goby" });
// mismatched: PS-shaped fixed into TRT-plh session (reproduces bad shot)
run("TRT-plh+FTXfixed", "TRT", { wetTemplateId: "plh-goby" }, ftxOmTemplate().fixed);
