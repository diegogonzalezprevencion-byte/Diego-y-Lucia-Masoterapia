import RefreshAgenda from "../../components/RefreshAgenda";
import RefreshContact from "../../components/RefreshContact";
import {catalog} from "../../lib/catalog";
export const metadata={title:"Agenda Masoterapia",description:"Agenda online tu masaje en Umbral Corporal.",alternates:{canonical:"/agenda-masoterapia"}};
export default async function AgendaMasoterapia({searchParams}:{searchParams:Promise<{servicio?:string|string[]}>}){const {servicio}=await searchParams;const chosen=catalog.find(s=>s.slug===servicio);return <main className="uc43"><RefreshAgenda initialService={chosen?.bookingLabel}/><RefreshContact/></main>}
