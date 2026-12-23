import { BUCKET, ext, extract, index, removeDocument, TYPES } from "../_shared/documents.ts";
import { byId } from "../_shared/engine/departments/index.ts";
import { type Caller, db, log, member, ok, serve, UserError, uuid } from "../_shared/server.ts";

const MAX = 20 * 1024 * 1024;
const departments = (v: unknown) => { if (!Array.isArray(v) || !v.length) return null; const d = [...new Set(v.map(Number))].filter((x) => byId[x]); return d.length ? d : null; };
async function docFor(c: Caller, id: unknown) {
  const { data } = await db.from("company_documents").select("*").eq("id", uuid(id)).maybeSingle();
  if (!data) throw new UserError("Document not found.", 404);
  const me = await member(c, data.company_id, "write");
  if (me.department_ids && data.allowed_departments && !data.allowed_departments.some((d: number) => me.department_ids!.includes(d))) throw new UserError("Document not found.", 404);
  return { doc: data, me };
}

const actions: Record<string, (b: any, c: Caller) => Promise<unknown>> = {
  /** Registers the file and returns a one-time address the browser uploads to. */
  async create(b, c) {
    const company_id = uuid(b.company_id); await member(c, company_id, "write");
    const name = String(b.name ?? "").replace(/[\u0000-\u001f\\/]/g, " ").trim().slice(0, 200), e = ext(name);
    if (!TYPES[e]) throw new UserError("Only PDF, DOCX, XLSX, CSV and TXT files can be added.");
    if (!(Number(b.size) > 0) || Number(b.size) > MAX) throw new UserError("Files can be up to 20 MB and must not be empty.");
    const id = crypto.randomUUID(), storage_path = `${company_id}/${id}/document.${e}`;
    const tags = (Array.isArray(b.tags) ? b.tags : []).map((t: unknown) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    const { error } = await db.from("company_documents").insert({ id, company_id, name, folder: String(b.folder || "General").slice(0, 80), category: b.category || "internal_policies", tags, size_bytes: Number(b.size), storage_path, allowed_departments: departments(b.allowed_departments), uploaded_by: c.id });
    if (error) throw new UserError("The document details are not valid.");
    const up = ok(await db.storage.from(BUCKET).createSignedUploadUrl(storage_path));
    return { document_id: id, path: up.path, token: up.token };
  },
  async ingest(b, c) {
    const { doc } = await docFor(c, b.document_id);
    try {
      const { data, error } = await db.storage.from(BUCKET).download(doc.storage_path);
      if (error || !data) throw new UserError("The file did not arrive. Upload it again.");
      if (data.size > MAX) throw new UserError("Files can be up to 20 MB.");
      await index(doc, await extract(doc.name, new Uint8Array(await data.arrayBuffer())));
      await log(doc.company_id, c.id, "added", "document", doc.id, `Added document: ${doc.name}`);
    } catch (e) {
      const m = e instanceof UserError ? e.message : "The file could not be read. It may be damaged or protected.";
      if (!(e instanceof UserError)) console.error(e);
      await db.from("company_documents").update({ status: "failed", error: m }).eq("id", doc.id);
      throw new UserError(m);
    }
  },
  /** Owners and admins delete at once (the app asks first). Everyone else creates an approval request. */
  async remove(b, c) {
    const { doc, me } = await docFor(c, b.document_id);
    if (["owner", "admin"].includes(me.role) || (doc.status === "failed" && doc.uploaded_by === c.id)) {
      await removeDocument(doc.id, doc.company_id);
      await log(doc.company_id, c.id, "deleted", "document", doc.id, `Deleted document: ${doc.name}`);
      return { deleted: true };
    }
    const { data: open } = await db.from("approvals").select("id").eq("company_id", doc.company_id).eq("status", "pending").contains("payload", { document_id: doc.id }).limit(1);
    if (!open?.length) ok(await db.from("approvals").insert({ company_id: doc.company_id, kind: "delete_data", title: `Delete “${doc.name}”`, reason: "A member asked to delete this document.", supporting: [`Folder: ${doc.folder}`, `Added on ${doc.created_at.slice(0, 10)}`], consequences: "The file and its searchable text are removed for good.", payload: { document_id: doc.id }, requested_by: c.id }).select("id"));
    return { deleted: false };
  },
  async access(b, c) {
    const { doc } = await docFor(c, b.document_id); await member(c, doc.company_id, "admin");
    ok(await db.from("company_documents").update({ allowed_departments: departments(b.allowed_departments) }).eq("id", doc.id).select("id"));
    await log(doc.company_id, c.id, "updated", "document", doc.id, `Changed who can read ${doc.name}`);
  },
};
serve(async (b, c) => { const f = !c.internal && Object.hasOwn(actions, b.action) ? actions[b.action] : null; if (!f) throw new UserError("Unknown action."); return await f(b, c); });
