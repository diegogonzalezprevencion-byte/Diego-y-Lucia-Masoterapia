import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
const root = new URL("../", import.meta.url).href;
const asModule = source => "data:text/javascript,"+encodeURIComponent(source);
const modules = {
  "next/server": asModule("export const NextResponse={json:(data,opts)=>new Response(JSON.stringify(data),{status:opts?.status||200,headers:opts?.headers})}"),
  "supabaseAdmin": asModule("export function getSupabaseAdmin(){return {client:globalThis.__testClient || null,error:null}}"),
  "email": asModule("export async function sendAdminReservationNotification(){return {ok:true}}")
};
registerHooks({resolve(specifier, context, nextResolve) {
  if (specifier==="next/server") return {url:modules[specifier],shortCircuit:true};
  const name=specifier.split("/").at(-1);
  if (specifier.startsWith(".") && ["supabaseAdmin","email"].includes(name)) return {url:modules[name],shortCircuit:true};
  if (specifier.startsWith(".") && !/\.(ts|mjs|js)$/.test(specifier)) return nextResolve(specifier+".ts",context);
  return nextResolve(specifier,context);
}});
const {POST}=await import(root+"app/api/reservas/route.ts");
const {GET}=await import(root+"app/api/disponibilidad/route.ts");
const {getLocalStore}=await import(root+"lib/localFallbackStore.ts");
const original=Date.now;
Date.now=()=>Date.parse("2026-12-17T19:00:00Z");
const s=getLocalStore(); const scope={area:"masoterapia",fecha:"2026-12-19",sucursal:"Santiago Centro",masoterapeuta:"Diego González"};
for(const hora of ["09:00","16:00","17:00"]) s.disponibilidad.push({...scope,hora,disponible:true,id:hora});
const call=hora=>POST(new Request("https://test/api/reservas",{method:"POST",body:JSON.stringify({...scope,hora,servicio:"Masaje Relajante",nombre:"Test",email:"test@example.invalid",telefono:"123"})}));
const query=()=>GET(new Request("https://test/api/disponibilidad?"+new URLSearchParams(scope)));
assert.deepEqual((await (await query()).json()).slots,["16:00","17:00"]);
assert.equal((await call("09:00")).status,409);
assert.equal(s.reservas.length,0);
assert.equal((await call("18:00")).status,409);
assert.equal((await call("16:00")).status,201);
assert.equal(s.reservas.length,1);
assert.equal((await call("16:00")).status,409);
assert.deepEqual((await (await query()).json()).slots,["17:00"]);
assert.equal((await call("25:00")).status,400);
console.log("PASS: public GET + POST local test; rejects <48 h, disabled, duplicate and invalid; accepts exact 48 h");
// Exercise Supabase branch with a deterministic in-memory query double.
const tables={disponibilidad:[...s.disponibilidad],reservas:[]};
globalThis.__testClient={from(table){
  let filters=[],op="select",payload,max=Infinity;
  const q={select(){return q},eq(k,v){filters.push(x=>x[k]===v);return q},neq(k,v){filters.push(x=>x[k]!==v);return q},limit(n){max=n;return q},
    maybeSingle(){return Promise.resolve({data:rows()[0]||null,error:null})},insert(v){op="insert";payload=v;return q},
    single(){if(op==="insert"){const row={...payload,id:"new-id"};tables[table].push(row);return Promise.resolve({data:row,error:null})}return Promise.resolve({data:rows()[0]||null,error:null})},
    then(resolve,reject){return Promise.resolve({data:rows(),error:null}).then(resolve,reject)}};
  const rows=()=>tables[table].filter(row=>filters.every(f=>f(row))).slice(0,max);return q;
}};
assert.deepEqual((await (await query()).json()).slots,["16:00","17:00"]);
assert.equal((await call("09:00")).status,409);
assert.equal(tables.reservas.length,0);
assert.equal((await call("18:00")).status,409);
assert.equal((await call("16:00")).status,201);
assert.equal(tables.reservas.length,1);
assert.equal((await call("16:00")).status,409);
assert.deepEqual((await (await query()).json()).slots,["17:00"]);
Date.now=original;
console.log("PASS: public GET + POST with simulated Supabase query; no real reservations or emails sent");
