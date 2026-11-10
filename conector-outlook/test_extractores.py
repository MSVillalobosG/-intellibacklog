import unittest
from pathlib import Path

from extractores import armar_mensaje, asunto_del_caso, cargar_patrones, usuario_de_correo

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

    def test_asunto_del_caso_omite_el_saludo(self):
        self.assertTrue(self.mensaje()["case_subject"].startswith("Solicito su amable apoyo con el cambio del precio"))
        self.assertIsNone(asunto_del_caso("Estimados cordial saludo"))
        self.assertTrue(asunto_del_caso("x " * 300).endswith("..."))

    def test_dueno_por_destinatario_o_fijo(self):
        self.assertEqual(self.mensaje()["owner_username"], "analista.prueba")
        self.assertEqual(self.mensaje(dueno_fijo="analista-uno")["owner_username"], "analista-uno")
        self.assertIsNone(self.mensaje(destinatario=None)["owner_username"])

    def test_sin_datos_no_se_inventa_nada(self):
        m = self.mensaje(asunto="Hola", cuerpo="Sin datos")
        self.assertTrue(all(m[c] is None for c in ("request_id", "order_number", "affected_user", "phone", "location", "description", "case_subject")))

    def test_usuario_valido_solo_si_cumple_el_formato_de_la_plataforma(self):
        self.assertEqual(usuario_de_correo("MVillalobos@x.com"), "mvillalobos")
        self.assertIsNone(usuario_de_correo("ab@x.com"))
        self.assertIsNone(usuario_de_correo(None))

    def test_la_aplicacion_no_se_extrae_porque_no_viene_en_el_correo(self):
        self.assertNotIn("application", self.mensaje())


if __name__ == "__main__":
    unittest.main()
