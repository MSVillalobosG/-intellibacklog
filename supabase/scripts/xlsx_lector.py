"""Lector mínimo de .xlsx (solo biblioteca estándar) para archivos grandes.

Lee únicamente las hojas que se piden (nunca la hoja oculta de 680 MB) y devuelve filas como {columna: texto}.
Uso:  from xlsx_lector import Libro;  libro = Libro(ruta);  for n, fila in libro.filas('Causa Raíz Nueva'): ...
"""
import html
import re
import zipfile


class Libro:
    def __init__(self, ruta):
        self.zip = zipfile.ZipFile(ruta)
        libro = self.zip.read('xl/workbook.xml').decode('utf8')
        rels = self.zip.read('xl/_rels/workbook.xml.rels').decode('utf8')
        destino = {m.group(1): m.group(2) for m in re.finditer(r'<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"', rels)}
        destino.update({m.group(2): m.group(1) for m in re.finditer(r'<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"', rels)})
        self.hojas = {}
        for m in re.finditer(r'<sheet [^>]*?name="([^"]+)"[^>]*?r:id="([^"]+)"', libro):
            self.hojas[html.unescape(m.group(1)).strip()] = 'xl/' + destino[m.group(2)].lstrip('/').replace('xl/', '')
        self._textos = None

    @property
    def textos(self):
        if self._textos is None:
            xml = self.zip.read('xl/sharedStrings.xml').decode('utf8')
            self._textos = [
                html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>', m.group(1), re.S)))
                for m in re.finditer(r'<si>(.*?)</si>', xml, re.S)
            ]
        return self._textos

    def filas(self, nombre, limite_bytes=60_000_000):
        ruta = self.hojas[nombre]
        if self.zip.getinfo(ruta).file_size > limite_bytes:
            raise ValueError(f'La hoja "{nombre}" pesa demasiado para leerla completa; no se necesita para la migración.')
        xml = self.zip.read(ruta).decode('utf8')
        for fila in re.finditer(r'<row [^>]*?r="(\d+)"[^>]*?(?:/>|>(.*?)</row>)', xml, re.S):
            datos = {}
            for celda in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', fila.group(2) or '', re.S):
                col, atributos, interior = celda.groups()
                valor = re.search(r'<v>(.*?)</v>', interior or '', re.S)
                if not valor:
                    continue
                texto = self.textos[int(valor.group(1))] if 't="s"' in atributos else html.unescape(valor.group(1))
                datos[col] = texto
            yield int(fila.group(1)), datos
