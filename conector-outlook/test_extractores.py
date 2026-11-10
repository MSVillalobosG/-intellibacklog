import re
import unittest
from pathlib import Path

from extractores import armar_mensaje, cargar_patrones, extraer_campo, resumen_cuerpo, usuario_de_correo

PATRONES = cargar_patrones(Path(__file__).with_name("patrones.json"))
CUERPO = "Se le asignó la solicitud.\r\nIDSOLICITUD: 123456\r\nAplicación: GESTOR \r\nSolicitante: Persona de Prueba\r\nDetalle de prueba."


class PruebasExtraccion(unittest.TestCase):
    def test_extrae_campos_del_cuerpo_y_limpia(self):
        m = armar_mensaje(message_id="<a@b>", recibido_iso="2026-10-23T10:00:00-05:00", asunto="Asignación", cuerpo=CUERPO,
                          destinatario="Analista.Prueba@ejemplo.com", patrones=PATRONES)
        self.assertEqual((m["request_id"], m["application"], m["affected_user"]), ("123456", "GESTOR", "Persona de Prueba"))
        self.assertEqual(m["owner_username"], "analista.prueba")

    def test_el_asunto_tiene_prioridad_sobre_el_cuerpo(self):
        self.assertEqual(extraer_campo(PATRONES["request_id"], "Solicitud No. 777777 asignada", CUERPO), "777777")

    def test_lo_que_no_aparece_queda_vacio_y_no_se_inventa(self):
        m = armar_mensaje(message_id="x", recibido_iso=None, asunto="Hola", cuerpo="Sin datos", destinatario=None, patrones=PATRONES)
        self.assertEqual((m["request_id"], m["application"], m["affected_user"], m["owner_username"]), (None, None, None, None))

    def test_usuario_valido_solo_si_cumple_el_formato_de_la_plataforma(self):
        self.assertEqual(usuario_de_correo("MVillalobos@x.com"), "mvillalobos")
        self.assertIsNone(usuario_de_correo("ab@x.com"))
        self.assertIsNone(usuario_de_correo("sin-arroba"))
        self.assertIsNone(usuario_de_correo(None))

    def test_dueno_fijo_manda_sobre_el_destinatario(self):
        m = armar_mensaje(message_id="x", recibido_iso=None, asunto="", cuerpo="", destinatario="otro@x.com", patrones=PATRONES, dueno_fijo="analista-uno")
        self.assertEqual(m["owner_username"], "analista-uno")

    def test_la_descripcion_se_recorta(self):
        self.assertTrue(resumen_cuerpo("x" * 5000).endswith("...") and len(resumen_cuerpo("x" * 5000)) == 1500)

    def test_patrones_sin_grupo_no_rompen(self):
        self.assertIsNone(extraer_campo([re.compile("Hola")], "Hola", ""))


if __name__ == "__main__":
    unittest.main()
