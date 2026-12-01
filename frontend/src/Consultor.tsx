import { FormEvent, useCallback, useEffect, useState } from "react";
import { fmtDate, http, setViewAs } from "./api";
import { Evidence, kindLabel, Loading, PillarBars } from "./ui";

const COMPANY_STATUS_LABEL: Record<string, string> = { invited: "Invitada", active: "Activa", disabled: "Desactivada" };
const companyStatusPill = (status: string) => `pill ${status === "active" ? "processed" : status === "disabled" ? "error" : ""}`;

export function Empresas({ onView }: { onView: (id: string, name: string) => void }) {
  const [dash, setDash] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [f, setF] = useState({ name: "", nit: "", admin_email: "" });
  const [invite_, setInvite] = useState<{ link: string; email: string } | null>(null);
  const [err, setErr] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [newEmail, setNewEmail] = useState("");
  const [genLink, setGenLink] = useState<{ label: string; link: string } | null>(null);

  const load = useCallback(async () => {
    setDash(await http("GET", "/admin/dashboard")); setRows(await http("GET", `/admin/companies?q=${encodeURIComponent(q)}`));
  }, [q]);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);

  async function invite(e: FormEvent) {
    e.preventDefault();
    try { setErr(""); const r = await http("POST", "/companies", { ...f, nit: f.nit || null }); setInvite({ link: r.link, email: r.email }); setF({ name: "", nit: "", admin_email: "" }); load(); } catch (x) { setErr((x as Error).message); }
  }

  async function openDetail(id: string) {
    setDetailId(id); setDetail(null); setGenLink(null); setNewEmail(""); setErr("");
    try { setDetail(await http("GET", `/companies/${id}/detail`)); } catch (x) { setErr((x as Error).message); }
  }
  function closeDetail() { setDetailId(null); setDetail(null); setGenLink(null); setNewEmail(""); }

  async function addPerson(e: FormEvent) {
    e.preventDefault();
    try {
      setErr(""); const r = await http("POST", `/companies/${detailId}/invitations`, { email: newEmail });
      setGenLink({ label: r.email, link: r.link }); setNewEmail("");
      setDetail(await http("GET", `/companies/${detailId}/detail`));
    } catch (x) { setErr((x as Error).message); }
  }

  async function resetFor(userId: string, email: string) {
    try { setErr(""); const r = await http("POST", `/companies/${detailId}/users/${userId}/reset-link`); setGenLink({ label: email, link: r.link }); }
    catch (x) { setErr((x as Error).message); }
  }

  async function toggleStatus() {
    const next = detail.profile.status === "disabled" ? "active" : "disabled";
    try {
      setErr(""); await http("POST", `/companies/${detailId}/status`, { status: next });
      setDetail(await http("GET", `/companies/${detailId}/detail`)); load();
    } catch (x) { setErr((x as Error).message); }
  }

  if (!dash) return <main className="card xwide">{err ? <p className="error">{err}</p> : <Loading />}</main>;
  return (
    <main className="card xwide">
      <h1>Empresas en la plataforma</h1>
      {dash && <div className="kpis">
        <div><b>{dash.active_companies}</b>Empresas activas</div><div><b>{dash.reviews_pending}</b>Diagnósticos por revisar</div>
        <div><b>{dash.avg_maturity ?? "—"}</b>Madurez promedio (de 5)</div><div><b>{dash.approved_use_cases}</b>Casos de uso aprobados</div></div>}
      <form onSubmit={invite} className="grid">
        <label>Razón social<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>NIT<input value={f.nit} onChange={(e) => setF({ ...f, nit: e.target.value })} /></label>
        <label>Correo del administrador<input required type="email" value={f.admin_email} onChange={(e) => setF({ ...f, admin_email: e.target.value })} /></label>
        <div><button type="submit">Invitar empresa</button></div></form>
      {invite_ && <p className="banner" role="status">Este es el link para <b>{invite_.email}</b>, envíaselo tú: <code id="invite-token">{invite_.link}</code></p>}
      {err && <p role="alert" className="error">{err}</p>}

      <section className="panel">
        <h2>Todas las empresas</h2>
        <label>Buscar<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o NIT" /></label>
        <table><thead><tr><th>Empresa</th><th>Estado</th><th>Correos</th><th>Etapa</th><th>Madurez</th><th>Última actividad</th><th></th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}>
            <td>{r.name}</td>
            <td><span className={companyStatusPill(r.status)}>{COMPANY_STATUS_LABEL[r.status] ?? r.status}</span></td>
            <td style={{ maxWidth: 240, whiteSpace: "normal" }}><small>{r.user_emails ?? "—"}{r.pending_emails && <><br /><span className="muted">pendiente: {r.pending_emails}</span></>}</small></td>
            <td>{r.stage}</td><td>{r.maturity ? `${r.maturity.level} (${r.maturity.average})` : "—"}</td><td>{r.last_activity ? fmtDate(r.last_activity) : "—"}</td>
            <td style={{ whiteSpace: "nowrap" }}><button className="link" onClick={() => openDetail(r.id)}>Ver detalle</button>{" · "}
              <button className="link" onClick={() => { setViewAs(r.id); onView(r.id, r.name); }}>Ver como empresa</button></td></tr>)}</tbody></table>
      </section>
      {dash?.pillar_average?.length > 0 && <section className="panel">
        <h2>Promedio por pilar</h2>
        <PillarBars scores={dash.pillar_average.map((p: any) => ({ label: p.label, score: p.avg, low: p.low }))} />
        <small className="muted">Empresas con diagnóstico generado ({dash.companies_with_diagnosis} de {dash.pillar_average[0]?.of ?? 0}).</small>
      </section>}

      {detailId && (
        <section className="panel">
          <div className="head2"><h2>{detail?.profile?.name ?? "Cargando…"}</h2><button className="secondary" onClick={closeDetail}>Cerrar</button></div>
          {detail && <>
            <p className="muted">NIT {detail.profile.nit ?? "—"} · {detail.profile.sector ?? "sin sector"} · creada {fmtDate(detail.profile.created_at)}</p>
            <p>Estado: <span className={companyStatusPill(detail.profile.status)}>{COMPANY_STATUS_LABEL[detail.profile.status]}</span>{" "}
              <button className="secondary" onClick={toggleStatus}>{detail.profile.status === "disabled" ? "Reactivar" : "Desactivar"}</button></p>
            {detail.profile.status === "disabled" && <p className="muted">Mientras esté desactivada, nadie de esta empresa puede iniciar sesión. Nada de sus datos se borra.</p>}

            <h3>Personas con cuenta</h3>
            <table><thead><tr><th>Correo</th><th>Rol</th><th>Desde</th><th></th></tr></thead>
              <tbody>{detail.users.map((u: any) => <tr key={u.id}><td>{u.email}</td><td>{u.role}</td><td>{fmtDate(u.created_at)}</td>
                <td><button className="link" onClick={() => resetFor(u.id, u.email)}>Restablecer contraseña</button></td></tr>)}
                {detail.users.length === 0 && <tr><td colSpan={4} className="muted">Nadie ha creado su cuenta todavía.</td></tr>}</tbody></table>

            <h3>Invitaciones</h3>
            <table><thead><tr><th>Correo</th><th>Enviada</th><th>Vence</th><th>Estado</th></tr></thead>
              <tbody>{detail.invitations.map((i: any) => <tr key={i.id}><td>{i.email}</td><td>{fmtDate(i.created_at)}</td><td>{fmtDate(i.expires_at)}</td><td>{i.status}</td></tr>)}
                {detail.invitations.length === 0 && <tr><td colSpan={4} className="muted">Sin invitaciones.</td></tr>}</tbody></table>

            <form onSubmit={addPerson} className="grid">
              <label>Invitar a otra persona (correo)<input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} /></label>
              <div><button type="submit">Generar enlace de invitación</button></div>
            </form>
            {genLink && <p className="banner" role="status">Este es el link para <b>{genLink.label}</b>, envíaselo tú: <code>{genLink.link}</code></p>}
          </>}
        </section>
      )}
    </main>
  );
}

export function Revision() {
  const [queue, setQueue] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Record<string, string>>({});
  const loadQ = useCallback(async () => { setQueue(await http("GET", "/review/queue")); setLoaded(true); }, []);
  useEffect(() => { loadQ().catch((e) => setErr(e.message)); }, [loadQ]);
  const open = async (id: string) => setR(await http("GET", `/review/${id}`));
  async function decide(type: string, id: string, action: string, extra: any = {}) {
    try { setErr(""); await http("POST", `/review/${r.id}/blocks/${type}/${id}`, { action, ...extra }); await open(r.id); } catch (e) { setErr((e as Error).message); }
  }
  async function publish() { try { setErr(""); await http("POST", `/review/${r.id}/publish`); setR(null); loadQ(); } catch (e) { setErr((e as Error).message); } }
  const Btns = ({ type, b, field }: { type: string; b: any; field: string }) => (
    <div className="actions">
      <span className={`pill ${b.review_status === "accepted" || b.review_status === "edited" ? "processed" : b.review_status === "rejected" ? "error" : ""}`}>{b.review_status}</span>
      <button disabled={b.evidence_status === "insuficiente" && type === "finding"} title={b.evidence_status === "insuficiente" ? "Evidencia insuficiente: edita o rechaza" : ""} onClick={() => decide(type, b.id, "accept")}>Aceptar</button>
      <button className="secondary" onClick={() => { const t = window.prompt("Texto editado", edit[b.id] ?? b[field]); if (t) decide(type, b.id, "edit", { new_text: t }); }}>Editar</button>
      <button className="secondary" onClick={() => { const why = window.prompt("Motivo del rechazo"); if (why) decide(type, b.id, "reject", { reason: why }); }}>Rechazar</button>
    </div>);
  if (!r) return (
    <main className="card wide"><h1>Cola de revisión</h1>{err && <p className="error">{err}</p>}
      {!loaded ? <Loading /> : (
      <table><thead><tr><th>Empresa</th><th>Versión</th><th>Hallazgos</th><th>Sin evidencia</th><th>Contradicciones</th><th></th></tr></thead>
        <tbody>{queue.map((q) => <tr key={q.id}><td>{q.name}</td><td>{q.version}</td><td>{q.findings}</td><td>{q.sin_evidencia}</td><td>{q.contradicciones}</td><td><button onClick={() => open(q.id)}>Revisar</button></td></tr>)}
          {queue.length === 0 && <tr><td colSpan={6} className="muted">No hay informes pendientes.</td></tr>}</tbody></table>)}</main>);
  const p = r.progress;
  return (
    <main className="card wide">
      <button className="link" onClick={() => { setR(null); loadQ(); }}>← Cola</button>
      <h1>{r.company_name} · versión {r.version}</h1>
      <p>Nivel {r.level} {r.level_name} · promedio {r.average} · {r.roles_responded} de {r.roles_total} roles. <strong>Revisados {p.reviewed} de {p.total}</strong></p>
      {err && <p role="alert" className="error">{err}</p>}
      <h3>Puntajes por pilar</h3>
      {r.pillars.map((x: any) => <div key={x.id} className="row2"><span>{x.label}: <strong>{x.score}</strong> (determinista, no editable)</span><Btns type="pillar" b={x} field="label" /></div>)}
      <h3>Hallazgos</h3>
      {r.findings.map((x: any) => <article key={x.id} className={`finding ${x.kind}`}>
        <header><span className="tag">{kindLabel[x.kind]}</span> <small className="muted">{x.pillar_label}</small> {x.evidence_status === "insuficiente" && <span className="pill error">Evidencia insuficiente</span>}</header>
        <strong>{x.title}</strong><p>{x.description}</p>{x.evidence.map((e: any) => <Evidence key={e.id} e={e} />)}<Btns type="finding" b={x} field="description" /></article>)}
      <h3>Recomendaciones</h3>
      {r.recommendations.map((x: any) => <div key={x.id} className="row2"><span>{x.text}</span><Btns type="recommendation" b={x} field="text" /></div>)}
      <p><button disabled={p.reviewed < p.total} onClick={publish}>Publicar informe</button> {p.reviewed < p.total && <small className="muted">Revisa todos los bloques para publicar.</small>}</p>
    </main>);
}

export function Banco() {
  const [qs, setQs] = useState<any[]>([]);
  const [f, setF] = useState({ text: "", pillar: "", roles: "" });
  const [pillars, setPillars] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => { setQs(await http("GET", "/admin/questions")); const m = await http("GET", "/admin/methodology"); setPillars(m[0].pillars); }, []);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);
  async function add(e: FormEvent) {
    e.preventDefault();
    try { setErr(""); await http("POST", "/admin/questions", { text: f.text, pillar: f.pillar || pillars[0].key, roles: f.roles.split(",").map((s) => s.trim()).filter(Boolean), weight: 1 }); setF({ text: "", pillar: "", roles: "" }); load(); } catch (x) { setErr((x as Error).message); }
  }
  if (!pillars.length) return <main className="card wide">{err ? <p className="error">{err}</p> : <Loading />}</main>;
  return (
    <main className="card wide"><h1>Banco de preguntas</h1>
      <form onSubmit={add} className="grid"><label>Pregunta<input required minLength={5} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>
        <label>Pilar<select value={f.pillar} onChange={(e) => setF({ ...f, pillar: e.target.value })}>{pillars.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>
        <label>Roles (vacío = todos)<input value={f.roles} onChange={(e) => setF({ ...f, roles: e.target.value })} /></label><div><button type="submit">Agregar</button></div></form>
      {err && <p role="alert" className="error">{err}</p>}
      <table><thead><tr><th>Pregunta</th><th>Pilar</th><th>Roles</th><th>v</th><th>Aporte</th><th></th></tr></thead>
        <tbody>{qs.map((q) => <tr key={q.id}><td>{q.text}</td><td>{q.pillar}</td><td>{q.roles.join(", ")}</td><td>{q.version}</td><td>{q.contribution}</td>
          <td><button className="link" onClick={async () => { const t = window.prompt("Editar pregunta", q.text); if (t) { await http("PUT", `/admin/questions/${q.key}`, { text: t, pillar: q.pillar, roles: q.roles[0] === "Todos" ? [] : q.roles, weight: q.weight }); load(); } }}>Editar</button>{" "}
            <button className="link" onClick={async () => { await http("DELETE", `/admin/questions/${q.key}`); load(); }}>Retirar</button></td></tr>)}</tbody></table></main>);
}

export function Metodologia() {
  const [ms, setMs] = useState<any[]>([]);
  const [cuts, setCuts] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => { const m = await http("GET", "/admin/methodology"); setMs(m); setCuts(m[0].thresholds.join(", ")); }, []);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);
  async function publish() {
    try { setErr(""); await http("POST", "/admin/methodology", { levels: ms[0].levels, thresholds: cuts.split(",").map(Number), formula: ms[0].formula }); load(); } catch (x) { setErr((x as Error).message); }
  }
  if (!ms.length) return <main className="card">{err ? <p className="error">{err}</p> : <Loading />}</main>;
  const m = ms[0];
  return (
    <main className="card wide"><h1>Metodología · versión {m.version}</h1>
      <p className="muted">{m.formula}</p>
      <ol>{m.levels.map((l: any) => <li key={l.level}><strong>{l.name}</strong>: {l.description}</li>)}</ol>
      <label>Cortes entre niveles (4, ascendentes)<input value={cuts} onChange={(e) => setCuts(e.target.value)} /></label>
      <button onClick={publish}>Publicar nueva versión</button>
      {err && <p role="alert" className="error">{err}</p>}
      <h3>Historial</h3><ul>{ms.map((x) => <li key={x.version}>v{x.version}{x.active ? " (vigente)" : ""} · cortes {x.thresholds.join(", ")} · {x.reports} informes</li>)}</ul></main>);
}

export function Analitica() {
  const [a, setA] = useState<any>(null);
  const [runs, setRuns] = useState<any[]>([]);
  const [cases, setCases] = useState<any[]>([]);
  const [bench, setBench] = useState<Record<string, any[]>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setA(await http("GET", "/admin/analytics")); setRuns(await http("GET", "/eval/runs"));
    setCases(await http("GET", "/eval/reference-cases"));
  }, []);
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [load]);
  const loadBench = async (caseId: string) => {
    const rows = await http("GET", `/eval/reference-cases/${caseId}/benchmark`);
    setBench((b) => ({ ...b, [caseId]: rows }));
  };
  useEffect(() => { cases.filter((c) => c.has_inputs).forEach((c) => loadBench(c.id).catch(() => {})); }, [cases]);
  if (!a) return <main className="card">{err ? <p className="error">{err}</p> : <Loading />}</main>;
  const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)} %`);
  async function runBenchmark(caseId: string) {
    setRunning(caseId); setErr("");
    try { await http("POST", `/eval/reference-cases/${caseId}/benchmark`, {}); await loadBench(caseId); }
    catch (e) { setErr((e as Error).message); } finally { setRunning(null); }
  }
  return (
    <main className="card wide"><h1>Analítica y evaluación</h1>
      <div className="kpis"><div><b>{pct(a.human_control.share)}</b>Informes con aprobación humana</div><div><b>{pct(a.evidence.share)}</b>Hallazgos con evidencia</div>
        <div><b>{a.avg_generation_seconds ?? "—"}</b>Segundos de generación</div><div><b>{a.compute_cost_per_cycle_usd ?? "—"}</b>USD por ciclo</div></div>
      <h3>Propuestas de la IA: aceptadas / editadas / rechazadas</h3>
      <ul>{Object.entries(a.review_proportions).map(([k, v]: any) => <li key={k}>{k}: {v.accept} / {v.edit} / {v.reject} (de {v.total})</li>)}</ul>
      <button onClick={async () => { await http("POST", "/eval/runs"); load(); }}>Congelar corrida de evaluación</button>
      <ul>{runs.map((r) => <li key={r.id}>{String(r.at).slice(0, 16)} · sistema {r.system_version}</li>)}</ul>

      <h3>Comparación entre modelos de Groq</h3>
      <p className="muted">Cada fila es una corrida del mismo caso de referencia con un modelo distinto. <b>Hallazgos</b> es cuántas propuestas del
        modelo lograron pasar la verificación: antes de contar algo como hallazgo, el sistema confirma que la cita exista textual en el documento
        o transcripción de origen — por eso <b>«Con cita verificada»</b> siempre va a coincidir con «Hallazgos» (nada se cuenta si no se verificó).
        Un modelo con 0 hallazgos no se «cayó»: corrió bien, pero no logró producir ninguna cita textual verificable. Haz clic en una fila para ver
        el pilar, el tipo y el texto exacto de cada hallazgo.</p>
      {err && <p role="alert" className="error">{err}</p>}
      {cases.filter((c) => c.has_inputs).length === 0 && <p className="muted">No hay casos de referencia con datos para comparar. Corre <code>python seed_benchmark.py</code>.</p>}
      {cases.filter((c) => c.has_inputs).map((c) => (
        <div key={c.id} className="panel">
          <div className="head2"><strong>{c.name}</strong>
            <button className="secondary" disabled={running === c.id} onClick={() => runBenchmark(c.id)}>
              {running === c.id ? "Corriendo…" : "Correr benchmark (modelos de Groq)"}</button></div>
          <table><thead><tr><th>Cuándo</th><th>Modelo</th><th>Segundos</th><th>Hallazgos</th><th>Error</th></tr></thead>
            <tbody>{(bench[c.id] ?? []).map((r: any) => (
              <tr key={r.id}>
                <td colSpan={5} style={{ padding: 0 }}>
                  <details>
                    <summary className="bench-row">
                      <span>{r.at ? new Date(r.at).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" }) : "—"}</span>
                      <span>{r.model ?? "—"}</span><span>{r.seconds} s</span>
                      <span>{r.findings_count} hallazgo{r.findings_count === 1 ? "" : "s"}</span>
                      <span>{r.error ? <span className="error">{r.error}</span> : "—"}</span>
                    </summary>
                    {r.findings_count > 0 ? (
                      <ul className="docs">{r.findings.map((f: any, i: number) => (
                        <li key={i}><span><b>{f.pilar}</b> · {f.tipo}<br />{f.titulo}
                          {f.citas?.map((cita: string, j: number) => <div key={j}><small className="muted">«{cita}»</small></div>)}</span></li>))}</ul>
                    ) : <p className="muted">Ningún hallazgo con cita verificable en esta corrida.</p>}
                  </details>
                </td>
              </tr>))}
              {(bench[c.id] ?? []).length === 0 && <tr><td colSpan={5} className="muted">Aún no se ha corrido.</td></tr>}</tbody></table>
        </div>))}
    </main>);
}

export { setViewAs };
