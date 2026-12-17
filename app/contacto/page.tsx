import ContactForm from "../../components/ContactForm";
import RefreshContact from "../../components/RefreshContact";
export const metadata={title:"Contacto",description:"Conversemos sobre tu bienestar en Umbral Corporal.",alternates:{canonical:"/contacto"}};
export default function Contacto(){return <main className="uc43"><RefreshContact/><section className="u43-section"><div className="u43-wrap"><div className="u43-panel u43-contact-form"><span className="u43-eyebrow">Envíanos un mensaje</span><h2>Formulario de contacto</h2><ContactForm/></div></div></section></main>}
