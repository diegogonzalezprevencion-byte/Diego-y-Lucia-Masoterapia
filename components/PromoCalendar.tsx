"use client";

import { useEffect, useState } from "react";
import { getChileCurrentMonth } from "../lib/monthlyOffers";

type Offer = { mes: number; mes_nombre: string; titulo: string; servicio: string; descripcion: string; descuento_percent: number; activo: boolean };

export default function PromoCalendar() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [currentMonth, setCurrentMonth] = useState(getChileCurrentMonth);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let lastMonth = getChileCurrentMonth();
    let requestId = 0;
    const load = async () => {
      const id = ++requestId;
      try {
        const response = await fetch("/api/ofertas", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok || !data.ok) throw Error();
        if (active && id === requestId) {
          setCurrentMonth(Number(data.months?.[0]) || getChileCurrentMonth());
          setOffers((data.ofertas || []).filter((offer: Offer) => offer.activo));
          setError(false);
        }
      } catch {
        if (active && id === requestId) setError(true);
      } finally {
        if (active && id === requestId) setLoading(false);
      }
    };
    const checkMonth = () => {
      const month = getChileCurrentMonth();
      if (month !== lastMonth) {
        lastMonth = month;
        setOffers([]);
        setCurrentMonth(month);
        setLoading(true);
        load();
      }
    };
    load();
    const timer = window.setInterval(checkMonth, 60000);
    window.addEventListener("focus", checkMonth);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", checkMonth); };
  }, []);

  return <section className="u43-section u43-cream" id="calendario-ofertas">
    <div className="u43-wrap">
      <div className="u43-headrow"><div>
        <span className="u43-eyebrow">Una invitación a cuidarte</span>
        <h2>Ofertas mensuales</h2><p>Mes actual y mes siguiente</p>
      </div></div>
      <div className="u43-offers">
        {offers.map(offer => <article className={`u43-offer ${offer.mes === currentMonth ? "u45-offer-current" : "u45-offer-next"}`} key={offer.mes}>
          <div>
            <div className="u43-month">{offer.mes_nombre}</div>
            <h3>{offer.titulo}</h3><p>{offer.servicio}</p><p className="u45-offer-desc">{offer.descripcion}</p>
            {offer.descuento_percent > 0 && <p><strong>{offer.descuento_percent}% de descuento automático</strong></p>}
          </div>
          <a className="u43-textlink" href="/#agenda">Ver agenda →</a>
        </article>)}
      </div>
      {loading ? <p>Cargando ofertas…</p> : error ? <p>No pudimos consultar las ofertas. Escríbenos para conocer las promociones.</p> : offers.length === 0 ? <p>Pronto compartiremos nuevas ofertas.</p> : null}
    </div>
  </section>;
}
