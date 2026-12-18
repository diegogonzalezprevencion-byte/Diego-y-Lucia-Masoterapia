import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../lib/supabaseAdmin";
import { createLocalId, getLocalStore, localFallbackWarning, sortByDateAndTime } from "../../../lib/localFallbackStore";
import { reservationWhatsAppMessage } from "../../../lib/whatsapp";
import { BOOKING_LEAD_MESSAGE, hasBookingLeadTime, isValidBookingDate, isBookingHour } from "../../../lib/bookingLeadTime";
import { sendAdminReservationNotification } from "../../../lib/email";

export const dynamic = "force-dynamic";

function getBranch(value: string | null | undefined) {
  return value || "Santiago Centro";
}

function getTherapist(value: string | null | undefined) {
  return value || "Diego González";
}

export async function GET() {
  const { client, error: configError } = getSupabaseAdmin();

  if (!client) {
    const store = getLocalStore();
    return NextResponse.json({
      ok: true,
      mode: "local-fallback",
      warning: configError || localFallbackWarning,
      reservas: [...store.reservas].sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
    });
  }

  const { data, error } = await client
    .from("reservas")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, mode: "supabase", reservas: data }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    for (const field of ["area", "servicio", "fecha", "hora", "nombre", "email", "telefono"]) {
      if (!body[field]) return NextResponse.json({ ok: false, error: `Falta el campo ${field}` }, { status: 400 });
    }

    if (!isValidBookingDate(body.fecha) || !isBookingHour(body.hora)) {
      return NextResponse.json({ ok: false, error: "Fecha u horario inválido." }, { status: 400 });
    }
    if (!hasBookingLeadTime(body.fecha, body.hora)) {
      return NextResponse.json({ ok: false, error: BOOKING_LEAD_MESSAGE, code: "BOOKING_LEAD_TIME" }, { status: 409 });
    }

    const sucursal = getBranch(body.sucursal);
    const masoterapeuta = getTherapist(body.masoterapeuta);
    const comentarios = typeof body.comentarios === "string" ? body.comentarios.trim() : "";
    const { client, error: configError } = getSupabaseAdmin();

    if (!client) {
      const store = getLocalStore();
      const existingReservation = store.reservas.find(
        (item) =>
          item.area === body.area &&
          item.fecha === body.fecha &&
          item.hora === body.hora &&
          item.sucursal === sucursal &&
          item.masoterapeuta === masoterapeuta &&
          item.estado !== "cancelada"
      );
      if (existingReservation) return NextResponse.json({ ok: false, error: "Este horario ya fue reservado." }, { status: 409 });

      const activeSlot = store.disponibilidad.some(item =>
        item.area === body.area && item.fecha === body.fecha && item.hora === body.hora &&
        item.sucursal === sucursal && item.masoterapeuta === masoterapeuta && item.disponible
      );
      if (!activeSlot) return NextResponse.json({ ok: false, error: "Este horario ya no está disponible." }, { status: 409 });
      if (!hasBookingLeadTime(body.fecha, body.hora)) {
        return NextResponse.json({ ok: false, error: BOOKING_LEAD_MESSAGE, code: "BOOKING_LEAD_TIME" }, { status: 409 });
      }

      const reserva = {
        id: createLocalId("res"),
        area: body.area,
        servicio: body.servicio,
        fecha: body.fecha,
        hora: body.hora,
        sucursal,
        masoterapeuta,
        nombre: body.nombre,
        email: body.email,
        telefono: body.telefono,
        comentarios,
        estado: "pendiente" as const,
        recordatorio_24h_enviado: false,
        recordatorio_dia_enviado: false,
        ultimo_recordatorio_at: null,
        created_at: new Date().toISOString()
      };
      store.reservas.push(reserva);
      const emailNotification = await sendAdminReservationNotification(reserva);

      return NextResponse.json({
        ok: true,
        mode: "local-fallback",
        warning: configError || localFallbackWarning,
        reserva,
        automation: {
          whatsappMessage: reservationWhatsAppMessage({ ...body, sucursal, masoterapeuta, comentarios }),
          emailNotification,
          remindersPrepared: true
        }
      }, { status: 201 });
    }

    const { data: existingReservation, error: reservationLookupError } = await client
      .from("reservas")
      .select("id")
      .eq("area", body.area)
      .eq("fecha", body.fecha)
      .eq("hora", body.hora)
      .eq("sucursal", sucursal)
      .eq("masoterapeuta", masoterapeuta)
      .neq("estado", "cancelada")
      .maybeSingle();

    if (reservationLookupError) return NextResponse.json({ ok: false, error: "No se pudo verificar la reserva." }, { status: 500 });
    if (existingReservation) return NextResponse.json({ ok: false, error: "Este horario ya fue reservado." }, { status: 409 });

    const { data: activeSlots, error: availabilityError } = await client
      .from("disponibilidad")
      .select("hora")
      .eq("area", body.area)
      .eq("fecha", body.fecha)
      .eq("hora", body.hora)
      .eq("sucursal", sucursal)
      .eq("masoterapeuta", masoterapeuta)
      .eq("disponible", true)
      .limit(1);

    if (availabilityError) return NextResponse.json({ ok: false, error: "No se pudo verificar la disponibilidad." }, { status: 500 });
    if (!activeSlots?.length) return NextResponse.json({ ok: false, error: "Este horario ya no está disponible." }, { status: 409 });

    const payload = {
      area: body.area,
      servicio: body.servicio,
      fecha: body.fecha,
      hora: body.hora,
      sucursal,
      masoterapeuta,
      nombre: body.nombre,
      email: body.email,
      telefono: body.telefono,
      comentarios,
      estado: "pendiente",
      recordatorio_24h_enviado: false,
      recordatorio_dia_enviado: false
    };

    // The chosen slot may have crossed the cutoff while querying the database.
    if (!hasBookingLeadTime(body.fecha, body.hora)) {
      return NextResponse.json({ ok: false, error: BOOKING_LEAD_MESSAGE, code: "BOOKING_LEAD_TIME" }, { status: 409 });
    }

    let { data, error } = await client
      .from("reservas")
      .insert(payload)
      .select()
      .single();

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

    const emailNotification = await sendAdminReservationNotification(data || payload);

    return NextResponse.json({
      ok: true,
      mode: "supabase",
      reserva: data,
      automation: {
        whatsappMessage: reservationWhatsAppMessage({ ...body, sucursal, masoterapeuta, comentarios }),
        emailNotification,
        remindersPrepared: true
      }
    }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "No se pudo procesar la solicitud." }, { status: 400 });
  }
}
