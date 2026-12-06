# Empaquetado MSIX para Microsoft Store

upchronos se compila con Tauri y necesita incluir el ejecutable del solver de Python junto a la carpeta completa de dependencias. El script `scripts/package-msix.ps1` prepara ambos dentro del paquete MSIX.

## Requisitos

- Windows 11, Node.js y Rust ya usados para compilar upchronos.
- Windows App Development CLI: `winget install Microsoft.WinAppCLI --source winget`.
- Una app MSIX/PWA creada en Partner Center y el nombre `upchronos` reservado.

## Valores de identidad

Desde Partner Center abre la página **Product identity / Identidad del producto** y copia exactamente estos valores:

- **Package/Identity Name** — `Name` de la identidad reservada.
- **Publisher** — nombre distinguido completo, normalmente empieza por `CN=`.
- **Publisher display name** — nombre público de editor configurado para la cuenta.

Estos datos deben coincidir con Partner Center; un nombre o editor distinto provoca que se rechace la carga.

## Crear el paquete

Desde `apps/desktop`:

```powershell
npm run package:msix -- `
  -PackageName "IDENTITY_NAME_DE_PARTNER_CENTER" `
  -Publisher "CN=VALOR_EXACTO_DE_PARTNER_CENTER" `
  -PublisherDisplayName "NOMBRE_PUBLICO_DEL_EDITOR"
```

El resultado queda en `src-tauri/target/release/bundle/msix/`. Incluye `upchronos.exe`, el solver y sus dependencias, y los recursos de icono derivados de `resources/logo.png`.

El script genera el paquete sin firma (`--no-sign`) y no instala certificados ni cambia la configuración de seguridad. Esa es la ruta para subirlo a Partner Center; Microsoft firma el MSIX después de que pase la certificación.

No subas un paquete hasta copiar la identidad exacta de Partner Center. El MSI que genera Tauri es otro formato y Microsoft no lo firma automáticamente.
