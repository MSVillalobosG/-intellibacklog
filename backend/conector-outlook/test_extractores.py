import unittest
from pathlib import Path

from base_sn1 import FilaSN1, comparar
from extractores import (armar_mensaje, asunto_del_caso, cargar_patrones, enmascarar_digitos, enmascarar_nombre, html_a_texto,
                         vista_previa)

PATRONES = cargar_patrones(Path(__file__).with_name("patrones.json"))
ASUNTO = "Asignación de Servicio No. 515752"
# Mismo formato del correo real, con datos ficticios.
CUERPO = (
    "Estimado(a), Analista de Prueba\r\n\r\n"
    "Le notificamos que la orden de servicio No.514911  ha sido asignada a ud, tenga en cuenta los siguientes detalles:\r\n\r\n"
    "Usuario:Persona de Prueba\r\nTeléfono: 1111 - EXT 1111\r\nUbicación: Sede Principal\r\n\r\n"
    "Descripción de la solicitud:\r\n\r\nEstimados cordial saludo\r\n\r\n\r\n"
    "Solicito su amable apoyo con el cambio del precio de la operación de referencia RF000001.\r\n\r\n"
    "Precio a modificar: 5.3262 USD\r\n\r\n"
    "Para ir a la Solicitud haga click aquí:\r\n\r\nPor favor no responda a este correo electrónico.\r\n"
)


class PruebasCorreoReal(unittest.TestCase):
    def mensaje(self, **extra):
        datos = dict(message_id="<id@x>", recibido_iso="2026-10-23T15:19:00-05:00", asunto=ASUNTO, cuerpo=CUERPO,
                     destinatario="Analista.Prueba@ejemplo.com", patrones=PATRONES)
        datos.update(extra)
        return armar_mensaje(**datos)

    def test_numero_de_solicitud_del_asunto_y_de_orden_del_cuerpo(self):
        m = self.mensaje()
        self.assertEqual((m["request_id"], m["order_number"]), ("515752", "514911"))

    def test_datos_del_solicitante_y_nombre_del_saludo(self):
        m = self.mensaje()
        self.assertEqual((m["affected_user"], m["phone"], m["location"], m["owner_name"]),
                         ("Persona de Prueba", "1111 - EXT 1111", "Sede Principal", "Analista de Prueba"))

    def test_la_descripcion_llega_hasta_el_enlace_y_conserva_los_saltos(self):
        d = self.mensaje()["description"]
        self.assertTrue(d.startswith("Estimados cordial saludo") and d.rstrip().endswith("5.3262 USD"))
        self.assertNotIn("haga click", d)
        self.assertIn("\n", d)

    def test_asunto_original_y_asunto_del_caso_son_distintos_y_se_conservan(self):
        m = self.mensaje()
        self.assertEqual(m["subject"], ASUNTO)                                   # asunto original → email_subject
        self.assertTrue(m["case_subject"].startswith("Solicito su amable apoyo con el cambio del precio"))
        self.assertNotEqual(m["case_subject"], m["subject"])
        self.assertTrue(m["description"].startswith("Estimados cordial saludo"))  # la descripción completa no se pierde
        self.assertIn("Precio a modificar: 5.3262 USD", m["description"])

    def test_asunto_del_caso_sin_saludo_ni_firma_y_solo_el_primer_parrafo(self):
        self.assertEqual(asunto_del_caso("Cordial saludo\n\nNo carga el reporte de cartera.\nDesde ayer.\n\nCliente: X\n\nAtentamente,\nJuan"),
                         "No carga el reporte de cartera. Desde ayer.")
        self.assertIsNone(asunto_del_caso("Estimados cordial saludo\n\nAtentamente, Juan"))
        self.assertTrue(asunto_del_caso("x " * 300).endswith("..."))

    def test_el_destinatario_no_identifica_al_analista_solo_un_usuario_fijo_a_proposito(self):
        m = self.mensaje()
        self.assertIsNone(m["owner_username"])                                   # el «Para» no se convierte en usuario
        self.assertEqual(m["recipient"], "Analista.Prueba@ejemplo.com")          # pero se conserva como metadato
        self.assertEqual(self.mensaje(dueno_fijo="analista-uno")["owner_username"], "analista-uno")

    def test_sin_datos_no_se_inventa_nada(self):
        m = self.mensaje(asunto="Hola", cuerpo="Sin datos")
        self.assertTrue(all(m[c] is None for c in ("request_id", "order_number", "affected_user", "phone", "location", "description")))

    def test_la_aplicacion_no_se_extrae_porque_no_viene_en_el_correo(self):
        self.assertNotIn("application", self.mensaje())


if __name__ == "__main__":
    unittest.main()


# Mismo correo en HTML, como lo entrega HTMLBody (tablas, párrafos vacíos, entidades y espacios duros). Datos ficticios.
HTML = (
    "<html><head><style>p{margin:0}</style></head><body>"
    "<p>Estimado(a), Analista de Prueba</p><p>&nbsp;</p>"
    "<p>Le notificamos que la orden de servicio No.514911&nbsp; ha sido asignada a ud, tenga en cuenta los siguientes detalles:</p>"
    "<table><tr><td><b>Usuario:</b></td><td>Persona de Prueba</td></tr>"
    "<tr><td><b>Tel&eacute;fono:</b></td><td>1111 - EXT 1111</td></tr>"
    "<tr><td><b>Ubicaci&oacute;n:</b></td><td>Sede Principal</td></tr></table>"
    "<p><b>Descripci&oacute;n de la solicitud:</b></p><p>&nbsp;</p><p>Estimados cordial saludo</p><p>&nbsp;</p><p>&nbsp;</p>"
    "<p>Solicito su amable apoyo con el cambio del precio promedio de la operaci&oacute;n de ingreso.</p>"
    "<p>Referencia de operaci&oacute;n: RF000001</p><p>Cliente: Cliente Ficticio</p><p>Precio a modificar: 5,3262 USD</p>"
    "<p>Para ir a la Solicitud haga click <a href='https://x'>aqu&iacute;</a></p><p>Por favor no responda a este correo.</p>"
    "<p>--<br>Firma corporativa · Tel 999</p></body></html>"
)


class PruebasHTMLYMetadatos(unittest.TestCase):
    def mensaje(self, **extra):
        datos = dict(message_id="<id@x>", recibido_iso="2026-10-23T15:19:00-05:00", asunto=ASUNTO, cuerpo="", html=HTML,
                     destinatario="Analista.Prueba@ejemplo.com", patrones=PATRONES, metadatos={"folder": "Prueba correos", "entry_id": "E1"})
        datos.update(extra)
        return armar_mensaje(**datos)

    def test_html_se_convierte_y_se_extraen_los_mismos_campos(self):
        m = self.mensaje()
        self.assertEqual((m["request_id"], m["order_number"], m["affected_user"], m["phone"], m["location"]),
                         ("515752", "514911", "Persona de Prueba", "1111 - EXT 1111", "Sede Principal"))
        self.assertEqual(m["metadata"]["body_source"], "html")

    def test_html_entidades_y_saltos(self):
        texto = html_a_texto("<p>Ubicaci&oacute;n:&nbsp;Sede</p><br><div>A&amp;B</div><style>x{}</style>")
        self.assertEqual(texto, "Ubicación: Sede\n\nA&B")

    def test_descripcion_despues_del_saludo_y_lineas_vacias_sin_perder_detalles_ni_tomar_la_firma(self):
        d = self.mensaje()["description"]
        self.assertTrue(d.startswith("Estimados cordial saludo"))
        for parte in ("cambio del precio promedio", "RF000001", "Cliente Ficticio", "5,3262 USD"):
            self.assertIn(parte, d)
        self.assertNotIn("Firma corporativa", d)
        self.assertIsNone(self.mensaje()["metadata"].get("description_review"))

    def test_numero_de_asignacion_extension_y_referencias_solo_como_metadatos(self):
        m = self.mensaje()
        self.assertEqual(m["metadata"]["assignment_number"], "515752")
        self.assertEqual(m["metadata"]["phone_extension"], "1111")
        self.assertEqual(m["metadata"]["business_refs"], ["RF000001"])
        self.assertNotIn("RF000001", (m["order_number"], m["request_id"]))

    def test_metadatos_del_mensaje_y_cuerpo_completo_se_conservan(self):
        m = self.mensaje()
        self.assertEqual((m["metadata"]["folder"], m["metadata"]["entry_id"]), ("Prueba correos", "E1"))
        self.assertIn("Firma corporativa", m["metadata"]["body_text"])  # el cuerpo íntegro, aunque la descripción no la incluya

    def test_si_el_html_no_trae_el_formato_se_usa_body(self):
        m = self.mensaje(html="<p>Solo una imagen</p>", cuerpo=CUERPO)
        self.assertEqual((m["metadata"]["body_source"], m["order_number"]), ("body", "514911"))

    def test_correo_sin_descripcion(self):
        cuerpo = CUERPO.split("Descripción de la solicitud:")[0]
        m = self.mensaje(html=None, cuerpo=cuerpo)
        self.assertIsNone(m["description"])
        self.assertIsNone(m["case_subject"])  # el servidor usa entonces el asunto del correo; no se inventa uno
        self.assertEqual(m["request_id"], "515752")

    def test_sin_pie_conocido_la_descripcion_queda_para_revision(self):
        cuerpo = CUERPO.split("Para ir a la Solicitud")[0] + "Atentamente,\nEquipo de soporte\nTel 999"
        m = self.mensaje(html=None, cuerpo=cuerpo)
        self.assertIn("Equipo de soporte", m["description"])  # no se descarta nada
        self.assertIn("Revisar", m["metadata"]["description_review"])

    def test_formato_diferente_reenviado_y_espacios(self):
        m = self.mensaje(asunto="RV:  ASIGNACIÓN DE SERVICIO No 515752 ", html=None,
                         cuerpo=CUERPO.replace("orden de servicio No.514911", "Orden de Servicio No. 514911").replace("Usuario:", "Usuario :  "))
        self.assertEqual((m["request_id"], m["order_number"], m["affected_user"]), ("515752", "514911", "Persona de Prueba"))


class PruebasBaseSN1(unittest.TestCase):
    FILAS = [FilaSN1("700100", "699300", "Abierta", "APP"), FilaSN1("700300", "701000")]

    def test_coincide(self):
        self.assertEqual(comparar(self.FILAS, "700100", "699300").estado, "coincide")

    def test_orden_distinta_va_a_revision(self):
        r = comparar(self.FILAS, "700100", "123")
        self.assertEqual(r.estado, "revision")
        self.assertIn("no coincide", r.detalle)

    def test_numeros_intercambiados_van_a_revision(self):
        self.assertEqual(comparar(self.FILAS, "701000", "700300").estado, "revision")

    def test_sin_coincidencia_no_inventa_relacion(self):
        r = comparar(self.FILAS, "515752", "514911")
        self.assertEqual((r.estado, r.fila), ("sin_coincidencia", None))

    def test_sin_solicitud(self):
        self.assertEqual(comparar(self.FILAS, None, "514911").estado, "revision")


class PruebasEnmascarado(unittest.TestCase):
    def test_enmascarado(self):
        self.assertEqual(enmascarar_digitos("1111 - EXT 1111"), "•••• - EXT ••11")
        self.assertEqual(enmascarar_nombre("Persona Segunda Prueba"), "Persona S. P.")
        self.assertTrue(vista_previa("Cuenta 123456 del cliente", 90).startswith("Cuenta •••••• del cliente"))


class PruebasCargaLocal(unittest.TestCase):
    """Carga local de demostración (conector.py --demo-local): mismas reglas de duplicados y de revisión que la ingesta real."""

    def setUp(self):
        import tempfile
        from conector import guardar_demo_local
        self.guardar = guardar_demo_local
        self.dir = Path(tempfile.mkdtemp())
        (self.dir / "frontend").mkdir()
        self.ruta = self.dir / "frontend" / ".ingesta-local" / "correos.json"
        self.m = armar_mensaje(message_id="<id@x>", recibido_iso="2026-10-23T15:19:00-05:00", asunto=ASUNTO, cuerpo=CUERPO,
                               destinatario="analista.prueba@ejemplo.com", patrones=PATRONES)

    def test_carga_una_vez_y_no_duplica_ni_copia_el_cuerpo_completo(self):
        import json
        self.assertIn("cargado", self.guardar([self.m], None, self.ruta)[0][1])
        self.assertIn("duplicado", self.guardar([self.m], None, self.ruta)[0][1])
        otro = dict(self.m, message_id="<otro@x>")
        self.assertIn("la solicitud ya estaba cargada", self.guardar([otro], None, self.ruta)[0][1])
        datos = json.loads(self.ruta.read_text(encoding="utf8"))
        self.assertEqual(len(datos), 1)
        self.assertEqual((datos[0]["request_id"], datos[0]["order_number"], datos[0]["subject"]), ("515752", "514911", ASUNTO))
        self.assertNotIn("body_text", datos[0]["metadata"])

    def test_correo_en_revision_no_se_carga(self):
        sn1 = {self.m["message_id"]: comparar([FilaSN1("515752", "999")], "515752", "514911")}
        self.assertTrue(self.guardar([self.m], sn1, self.ruta)[0][1].startswith("revisión"))
        self.assertEqual(self.ruta.read_text(encoding="utf8").strip(), "[]")


NOMBRE = "Johann Fernando Pitto Giraldo"


def correo(saludo: str, **extra):
    cuerpo = CUERPO.replace("Estimado(a), Analista de Prueba", saludo)
    datos = dict(message_id="<id@x>", recibido_iso=None, asunto=ASUNTO, cuerpo=cuerpo, destinatario=None, patrones=PATRONES)
    datos.update(extra)
    return armar_mensaje(**datos)


class PruebasNombreDelAnalista(unittest.TestCase):
    """El analista sale del saludo del cuerpo («Estimado(a), Nombre Completo»), nunca del remitente, destinatario ni asunto."""

    def test_nombre_completo_del_saludo(self):
        self.assertEqual(correo(f"Estimado(a), {NOMBRE}")["owner_name"], NOMBRE)

    def test_espacios_y_signos_externos_se_limpian_sin_recortar_el_nombre(self):
        self.assertEqual(correo("Estimado(a),   Johann   Fernando \u00a0Pitto Giraldo  ,")["owner_name"], NOMBRE)
        self.assertEqual(correo(f"Estimado(a), {NOMBRE}.")["owner_name"], NOMBRE)
        self.assertEqual(correo(f"Estimado(a), {NOMBRE}:")["owner_name"], NOMBRE)

    def test_no_se_queda_con_el_primer_nombre_ni_captura_el_saludo(self):
        n = correo(f"Estimado(a), {NOMBRE}")["owner_name"]
        self.assertNotEqual(n, "Johann")
        self.assertNotIn("Estimado", n)

    def test_un_nombre_parcial_se_extrae_tal_cual_y_el_servidor_decide_que_no_asigna(self):
        self.assertEqual(correo("Estimado(a), Johann")["owner_name"], "Johann")

    def test_html_con_strong_b_y_entidades(self):
        for saludo in (f"<strong>{NOMBRE}</strong>", f"<b>{NOMBRE}</b>", f"<span> <b>Johann</b>&nbsp;Fernando Pitto&nbsp;Giraldo</span>"):
            html = (f"<html><body><p>Estimado(a), {saludo}</p><p>Le notificamos que la orden de servicio No.514911 ha sido asignada a ud</p>"
                    "<p>Usuario:Persona de Prueba</p><p>Descripci&oacute;n de la solicitud:</p><p>Estimados cordial saludo</p>"
                    "<p>Para ir a la Solicitud haga click aqu&iacute;:</p></body></html>")
            m = armar_mensaje(message_id="<id@x>", recibido_iso=None, asunto=ASUNTO, cuerpo="", html=html, destinatario=None, patrones=PATRONES)
            self.assertEqual(m["owner_name"], NOMBRE, saludo)
            self.assertEqual((m["request_id"], m["order_number"]), ("515752", "514911"))

    def test_la_descripcion_no_se_mezcla_con_el_nombre_ni_su_saludo_se_toma_por_el_analista(self):
        cuerpo = CUERPO.replace("Estimado(a), Analista de Prueba", "Buen día")      # sin saludo al analista
        cuerpo = cuerpo.replace("Estimados cordial saludo", "Estimado(a), Otra Persona")  # saludo DENTRO de la descripción
        m = armar_mensaje(message_id="<id@x>", recibido_iso=None, asunto=ASUNTO, cuerpo=cuerpo, destinatario=None, patrones=PATRONES)
        self.assertIsNone(m["owner_name"])
        self.assertIn("Otra Persona", m["description"])                              # la descripción conserva su texto
        self.assertNotIn("Analista de Prueba", m["description"])

    def test_remitente_destinatario_asunto_y_usuario_afectado_no_cambian_al_analista(self):
        m = correo(f"Estimado(a), {NOMBRE}", destinatario="otra.persona@ejemplo.com",
                   asunto="Asignación de Servicio No. 515752 - Otra Persona", metadatos={"sender": "remitente@ejemplo.com"})
        self.assertEqual(m["owner_name"], NOMBRE)
        self.assertIsNone(m["owner_username"])
        self.assertEqual(m["recipient"], "otra.persona@ejemplo.com")
        self.assertEqual(m["metadata"]["sender"], "remitente@ejemplo.com")
        self.assertEqual(m["affected_user"], "Persona de Prueba")

    def test_solicitud_y_orden_siguen_siendo_campos_independientes(self):
        m = correo(f"Estimado(a), {NOMBRE}")
        self.assertEqual((m["request_id"], m["order_number"]), ("515752", "514911"))


class PruebasTelefonoVacio(unittest.TestCase):
    def test_telefono_vacio_de_helpeople_no_se_guarda_como_texto(self):
        m = correo("Estimado(a), Johann Fernando Pitto Giraldo")
        self.assertEqual(m["phone"], "1111 - EXT 1111")
        cuerpo = CUERPO.replace("Teléfono: 1111 - EXT 1111", "Teléfono: - EXT")
        m = armar_mensaje(message_id="<id@x>", recibido_iso=None, asunto=ASUNTO, cuerpo=cuerpo, destinatario=None, patrones=PATRONES)
        self.assertIsNone(m["phone"])


class PruebasSaludoDelAsunto(unittest.TestCase):
    def test_buen_dia_y_variantes_no_son_el_asunto_del_caso(self):
        for saludo in ("Buen día.", "Buen dia", "Buenos días", "Buenas tardes", "Buenas noches"):
            self.assertEqual(asunto_del_caso(f"{saludo}\n\nNo carga el reporte de cartera."), "No carga el reporte de cartera.", saludo)


# Correos reales de asignación reenviados («RV:») a la carpeta: encabezado De/Enviados/Para/Asunto, línea separadora y espacios.
REENVIO_PLANO = (
    "\r\n\r\n________________________________\r\n"
    "De: helpdeskcolombia@credicorpcapital.com <helpdeskcolombia@credicorpcapital.com>\r\n"
    "Enviados: lunes, 23 de noviembre de 2026 16:19:56 (UTC-05:00) Bogota, Lima, Quito, Rio Branco\r\n"
    "Para: Johnsson Sierra Martinez - GFT Technologies <jsierram@credicorpcapital.com>\r\n"
    "Asunto: Asignación de Servicio No. 526354\r\n\r\n"
    "Estimado(a), Johnsson Sierra Martinez\r\n\r\n"
    "Le notificamos que la orden de servicio No.525518  ha sido asignada a ud, tenga en cuenta los siguientes detalles:\r\n\r\n"
    "Usuario:LILIA INES MARTINEZ RAMIREZ\r\nTeléfono: 0 - EXT 0\r\nUbicación: Ultraserfinco\r\n\r\n"
    "Descripción de la solicitud:\r\n\r\nTe confirmo pagina de consulta de Credicorp Capital Colombia\r\n\r\n\r\n\r\nCordialmente,\r\n"
)
REENVIO_HTML = (
    '<html><body><div><p>&nbsp;</p></div><hr style="display:inline-block;width:98%"><div id="divRplyFwdMsg">'
    "<b>De:</b> helpdeskcolombia@credicorpcapital.com &lt;helpdeskcolombia@credicorpcapital.com&gt;<br>"
    "<b>Enviados:</b> lunes, 23 de noviembre de 2026 16:46:00 (UTC-05:00) Bogota<br>"
    "<b>Para:</b> Johnsson Sierra Martinez - GFT Technologies &lt;jsierram@credicorpcapital.com&gt;<br>"
    "<b>Asunto:</b> Asignación de Servicio No. 526394</div><div>&nbsp;</div>"
    "<p>Estimado(a), Johnsson Sierra Martinez</p><p>Le notificamos que la orden de servicio No.525558&nbsp; ha sido asignada a ud</p>"
    "<p>Usuario:Stephany Andrea Ortiz Garzon<br>Teléfono: - EXT<br>Ubicación: colombia</p><p>Descripción de la solicitud:</p>"
    "<p>&nbsp;</p><p>&nbsp;</p><p>Buen día,</p><p>&nbsp;</p><p>Agradezco su colaboración generando un reporte de los fondos de Fonval.</p>"
    "</body></html>"
)


class PruebasCorreoReenviado(unittest.TestCase):
    def test_reenvio_en_texto_plano(self):
        m = armar_mensaje(message_id="<r1@x>", recibido_iso=None, asunto="RV: Asignación de Servicio No. 526354", cuerpo=REENVIO_PLANO,
                          destinatario=None, patrones=PATRONES)
        self.assertEqual((m["request_id"], m["order_number"]), ("526354", "525518"))
        self.assertEqual(m["owner_name"], "Johnsson Sierra Martinez")          # el analista del saludo, no quien reenvía
        self.assertEqual(m["affected_user"], "LILIA INES MARTINEZ RAMIREZ")
        self.assertEqual(m["location"], "Ultraserfinco")
        self.assertIsNone(m["phone"])                                          # «0 - EXT 0» es el teléfono vacío de Helpeople
        self.assertEqual(m["case_subject"], "Te confirmo pagina de consulta de Credicorp Capital Colombia")
        self.assertIn("De: helpdeskcolombia", m["metadata"]["body_text"])     # el cuerpo completo se conserva tal cual

    def test_reenvio_en_html_con_lineas_y_espacios(self):
        m = armar_mensaje(message_id="<r2@x>", recibido_iso=None, asunto="RV: Asignación de Servicio No. 526394", cuerpo="",
                          html=REENVIO_HTML, destinatario=None, patrones=PATRONES)
        self.assertEqual((m["request_id"], m["order_number"]), ("526394", "525558"))
        self.assertEqual(m["owner_name"], "Johnsson Sierra Martinez")
        self.assertEqual(m["affected_user"], "Stephany Andrea Ortiz Garzon")
        self.assertIsNone(m["phone"])
        self.assertEqual(m["case_subject"], "Agradezco su colaboración generando un reporte de los fondos de Fonval.")
        self.assertFalse(m["description"].startswith("\n"))

    def test_comentario_de_quien_reenvia_no_se_toma_como_dato(self):
        cuerpo = "Usuario: alguien que comenta\nEstimado(a), Otra Persona\n\n" + REENVIO_PLANO
        m = armar_mensaje(message_id="<r3@x>", recibido_iso=None, asunto="RV: Asignación de Servicio No. 526354", cuerpo=cuerpo,
                          destinatario=None, patrones=PATRONES)
        self.assertEqual(m["affected_user"], "LILIA INES MARTINEZ RAMIREZ")
        self.assertEqual(m["owner_name"], "Johnsson Sierra Martinez")

    def test_reenvio_doble_lee_el_correo_original(self):
        doble = ("________________\nDe: Otra Persona <otra@x.com>\nEnviado: martes\nPara: Milton <m@x.com>\nAsunto: RV: Asignación\n\n"
                 "mira este\n" + REENVIO_PLANO)
        m = armar_mensaje(message_id="<r4@x>", recibido_iso=None, asunto="RV: RV: Asignación de Servicio No. 526354", cuerpo=doble,
                          destinatario=None, patrones=PATRONES)
        self.assertEqual((m["request_id"], m["owner_name"]), ("526354", "Johnsson Sierra Martinez"))

    def test_correo_directo_no_cambia(self):
        m = correo("Estimado(a), Johann Fernando Pitto Giraldo")
        self.assertEqual(m["owner_name"], "Johann Fernando Pitto Giraldo")
        self.assertEqual(m["phone"], "1111 - EXT 1111")


AVISO_REENVIADO = (
    "\n________________________________\n"
    "De: Helpdesk Colombia <helpdeskcolombia@credicorpcapital.com>\n"
    "Enviados: martes, 24 de noviembre de 2026 14:26:03 (UTC-05:00) Bogota, Lima, Quito, Rio Branco\n"
    "Para: Andersson Fabian Zapata Martinez <azapata@example.com>; Johnsson Sierra Martinez - GFT Technologies <jsierram@example.com>\n"
    "Cc: Lilian Andrea Guerrero Barajas <lguerrero@example.com>\n"
    "Asunto: RE: Actualización beneficiarios Preliquidación utilidades 370531 - FAP ROCK PROJECTS\n\n\n"
    "Buen día,\nEstimado usuario\nEl ticket  526617   ha sido asignado a @Johnsson Sierra Martinez - GFT Technologies\n"
    "**Tu solicitud será respondida lo antes posible. **\n\n"
    "________________________________________\n"
    "De: Andersson Fabian Zapata Martinez <azapata@example.com>\nEnviado: martes, 24 de noviembre de 2026 11:02\n"
    "Para: Help Desk TI Colombia <helpdeskti@example.com>\nAsunto: Actualización beneficiarios Preliquidación utilidades 370531 - FAP ROCK PROJECTS\n\n"
    "Buen día, mensaje original del usuario.\n"
)


class PruebasAvisoDeTicket(unittest.TestCase):
    def test_el_asunto_del_caso_es_el_del_hilo_de_helpdesk(self):
        from extractores import aviso_de_ticket
        self.assertEqual(aviso_de_ticket("RV: Actualización beneficiarios Preliquidación utilidades 370531 - FAP ROCK PROJECTS", None, AVISO_REENVIADO),
                         ("526617", "RE: Actualización beneficiarios Preliquidación utilidades 370531 - FAP ROCK PROJECTS"))

    def test_aviso_directo_sin_reenvio_usa_el_asunto_del_correo(self):
        from extractores import aviso_de_ticket
        self.assertEqual(aviso_de_ticket("RE: Falla SIF **URGENTE**", None, "Buen día,\nEl ticket 526600 ha sido asignado a @Ana"),
                         ("526600", "RE: Falla SIF **URGENTE**"))

    def test_aviso_en_html(self):
        from extractores import aviso_de_ticket
        html = ("<div><b>De:</b> Helpdesk<br><b>Enviados:</b> martes<br><b>Para:</b> Ana<br><b>Asunto:</b> RE: Error WhatsApp Business</div>"
                "<p>Buen día,</p><p>El ticket&nbsp; 526700 &nbsp;ha sido asignado a @Ana</p>")
        self.assertEqual(aviso_de_ticket("RV: Error WhatsApp Business", html, ""), ("526700", "RE: Error WhatsApp Business"))

    def test_la_asignacion_y_los_correos_sin_aviso_no_son_avisos(self):
        from extractores import aviso_de_ticket
        self.assertIsNone(aviso_de_ticket("RV: Asignación de Servicio No. 526617", None, REENVIO_PLANO))
        self.assertIsNone(aviso_de_ticket("RE: otra cosa", None, "Buen día, gracias por la información."))
