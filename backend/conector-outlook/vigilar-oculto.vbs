' Intellibacklog - lanza vigilar-silencioso.cmd sin mostrar ninguna ventana.
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
carpeta = fso.GetParentFolderName(WScript.ScriptFullName)
shell.Run "cmd /c """ & carpeta & "\vigilar-silencioso.cmd""", 0, False
