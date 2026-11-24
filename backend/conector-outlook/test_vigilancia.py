import tempfile
import unittest
from pathlib import Path

from vigilancia import cargar_estado, esta_pendiente, guardar_estado, podar, registrar


class PruebasVigilancia(unittest.TestCase):
    def test_un_mensaje_nuevo_esta_pendiente_y_uno_creado_o_duplicado_no_se_reenvia(self):
        estado: dict = {}
        self.assertTrue(esta_pendiente(estado, "m1", 1000))
        registrar(estado, "m1", "creado", 1000)
        registrar(estado, "m2", "duplicado", 1000)
        self.assertFalse(esta_pendiente(estado, "m1", 10**9))
        self.assertFalse(esta_pendiente(estado, "m2", 10**9))
        self.assertTrue(esta_pendiente(estado, "m3", 1000))

    def test_revision_y_rechazado_se_reintentan_pasado_su_tiempo(self):
        estado: dict = {}
        registrar(estado, "r", "revision", 0)
        registrar(estado, "x", "rechazado", 0)
        self.assertFalse(esta_pendiente(estado, "r", 60))
        self.assertTrue(esta_pendiente(estado, "r", 31 * 60))
        self.assertFalse(esta_pendiente(estado, "x", 31 * 60))
        self.assertTrue(esta_pendiente(estado, "x", 7 * 3600))

    def test_el_estado_se_guarda_y_se_recupera_sin_contenido_del_correo(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "estado.json"
            estado: dict = {}
            registrar(estado, "<id@x>", "creado", 5)
            guardar_estado(ruta, estado)
            self.assertEqual(cargar_estado(ruta), estado)
            self.assertEqual(set(estado["<id@x>"]), {"status", "ts"})

    def test_un_archivo_ausente_o_danado_no_detiene_la_vigilancia(self):
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "estado.json"
            self.assertEqual(cargar_estado(ruta), {})
            ruta.write_text("{no es json", encoding="utf8")
            self.assertEqual(cargar_estado(ruta), {})
            ruta.write_text('[1, 2]', encoding="utf8")
            self.assertEqual(cargar_estado(ruta), {})

    def test_se_podan_los_registros_muy_antiguos(self):
        estado: dict = {}
        registrar(estado, "viejo", "creado", 0)
        registrar(estado, "reciente", "creado", 100 * 24 * 3600)
        podar(estado, 100 * 24 * 3600)
        self.assertEqual(set(estado), {"reciente"})


if __name__ == "__main__":
    unittest.main()


class PruebasCorreoOriginal(unittest.TestCase):
    def test_solo_se_sube_el_msg_de_correos_que_crearon_o_enlazaron_un_caso(self):
        from vigilancia import marcar_msg, msg_pendiente
        estado: dict = {}
        registrar(estado, "<a>", "creado", 1000.0)
        registrar(estado, "<b>", "duplicado", 1000.0)
        registrar(estado, "<c>", "rechazado", 1000.0)
        registrar(estado, "<d>", "revision", 1000.0)
        self.assertEqual([m for m in ("<a>", "<b>", "<c>", "<d>", "<x>") if msg_pendiente(estado, m)], ["<a>", "<b>"])

    def test_un_error_se_reintenta_y_lo_subido_u_omitido_no(self):
        from vigilancia import marcar_msg, msg_pendiente
        estado: dict = {}
        registrar(estado, "<a>", "creado", 1000.0)
        marcar_msg(estado, "<a>", "error")
        self.assertTrue(msg_pendiente(estado, "<a>"))
        marcar_msg(estado, "<a>", "subido")
        self.assertFalse(msg_pendiente(estado, "<a>"))
        registrar(estado, "<b>", "creado", 1000.0)
        marcar_msg(estado, "<b>", "omitido")
        self.assertFalse(msg_pendiente(estado, "<b>"))

    def test_la_marca_del_msg_sobrevive_a_guardar_y_cargar_el_estado(self):
        from vigilancia import marcar_msg, msg_pendiente
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = Path(carpeta) / "estado.json"
            estado: dict = {}
            registrar(estado, "<a>", "creado", 1000.0)
            marcar_msg(estado, "<a>", "subido")
            guardar_estado(ruta, estado)
            self.assertFalse(msg_pendiente(cargar_estado(ruta), "<a>"))
