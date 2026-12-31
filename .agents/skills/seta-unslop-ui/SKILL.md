---
name: seta-unslop-ui
description: >-
  Workflow and UI/UX quality gate for SETA Aragua (app-seta) built on top of
  unslop-anything. Use whenever creating, editing, reviewing, or refactoring
  screens, modals, forms, or shared UI components under app/ or src/ in this
  project so every change preserves the Dark Institutional Ledger design system,
  passes the unslop-anything detector with zero regressions, preserves wiring,
  and builds cleanly for Expo mobile and Web.
---

# SETA Aragua — UI/UX & Unslop Quality Workflow

Usa esta skill en cada nueva pantalla, modal, formulario o refactor visual dentro de `app-seta`.

## 1. Contexto de diseño vigente

Antes de editar UI, lee `.unslop-anything/chart.md` y `.unslop-anything/config.json`.

Identidad visual oficial (**Dark Institutional Ledger**):
- **Canvas**: `#0B1120` (slate profundo institucional).
- **Cabecera**: `#071738` con filete tricolor Aragua de `2px` (`amber-500`, `red-700`, `blue-700`).
- **Superficies**: `#0f172a` (`bg-slate-900`) y bordes finos `border-slate-800`; usa divisores `border-slate-800` antes de apilar tarjetas anidadas.
- **Colores semánticos (un solo significado por color)**:
  - Ámbar (`#f59e0b` / `amber-600`): acción primaria y códigos oficiales (`planilla_code`, `RIF`, tasa BCV).
  - Rojo (`#c2182b` / `red-700`): deuda vencida, rechazo o acción destructiva (siempre con confirmación).
  - Esmeralda (`#10b981` / `emerald-600`): solvente, pago aprobado y acreditado.
  - Celeste (`#38bdf8` / `sky-400`): saldo a favor y filtros secundarios.
- **Tipografía**:
  - Solo dos pesos en la jerarquía (`font-semibold` y `font-bold`); nunca `font-black`.
  - Etiquetas en *Sentence case* (nunca `uppercase` con `tracking-*`).
  - Montos, fechas, códigos y referencias siempre en `font-mono` (cifras tabulares).
- **Layout universal (móvil + Web)**:
  - Limita el ancho del contenido principal y de los modales a `max-w-3xl w-full mx-auto` (o `max-w-2xl` / `max-w-sm` en diálogos).
  - Mantén `global.css` con `:focus-visible` en anillo ámbar y soporte a `prefers-reduced-motion`.

## 2. Primitivas obligatorias de `src/components/`

Reutiliza siempre las primitivas existentes en lugar de duplicar controles:
- `ScreenHeader`: cabecera institucional con `safe-area`, retorno seguro y botón de notificaciones.
- `ActionButton`: botones con `Pressable`, estado `pressed`, `min-h-[48px]` (`40px` compacto), `accessibilityRole="button"` y variantes (`primary | secondary | danger | success | ghost`).
- `SetaIcon`: único set de iconos vectoriales SVG (`strokeWidth={1.85}`) sobre `react-native-svg`. **Nunca uses emojis** (`📊`, `📄`, `✏️`, `⚠️`, `✕`, `✓`, etc.) como iconos de interfaz.
- `IdentityDocInput`, `PhoneInput`, `DateMaskedInput`, `SelectPicker` (desplegable con búsqueda para formularios en lugar de chips horizontales deslizables), `PaginationBar`, `NotificationsModal`, `SetaLogo`.
- Exportación de archivos (PDF / Excel): usa `exportHtmlToPdf` y `shareBase64File` de `@/src/utils/fileExport` (escribe en `Paths.cache` con `expo-file-system` v58 antes de compartir para evitar rechazos de permisos en Expo Go Android).
- Alertas y confirmaciones: usa `showAlert` desde `@/src/utils/alert` (nunca `Alert.alert`, que no funciona en Web).

## 3. Reglas técnicas de interacción y rendimiento

1. **Listas virtualizadas**: nunca renderices `.map()` dentro de `<ScrollView>`. Usa `<FlatList>` (vertical u horizontal) con `keyExtractor`, `ListHeaderComponent`, `ListEmptyComponent` (`undefined` cuando está cargando, no `null` por tipado estrictamente de RN) y `ListFooterComponent`. Nunca anides un `<FlatList>` vertical dentro de un `<ScrollView>` vertical.
2. **Manejo de teclado**: toda pantalla o `<Modal>` que contenga `<TextInput>` debe envolverse en `<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>` y establecer `keyboardShouldPersistTaps="handled"` en su `<ScrollView>` o `<FlatList>`.
3. **Accesibilidad**:
   - Todo `<Image>` debe incluir `alt="..."` y `accessibilityLabel="..."`.
   - Controles táctiles de al menos `44px` de altura (o `36-40px` con margen en chips horizontales) y `accessibilityRole` + `accessibilityState`.
   - Nunca uses `—` (em-dash) ni puntos medios decorativos (`·` / `•`) pegados en cadenas de resumen o etiquetas de botones (`template-punctuation`).
4. **Inmutabilidad del dominio**: nunca alteres RPCs, validaciones Zod, cálculos de fórmulas ni flujos de negocio al hacer mejoras visuales.

## 4. Procedimiento de verificación obligatorio

Antes de dar por terminada cualquier tarea de UI en `app-seta`, ejecuta en PowerShell (sin `&&`, usando `;` y revisando `$LASTEXITCODE`):

1. **Grabar wiring antes de editar** (solo en refactors grandes):
   ```powershell
   node "C:\Users\Admin\.gemini\config\skills\unslop-anything\scripts\record.js" app src
   ```
2. **Ejecutar el detector `unslop-anything`** (meta: `0` hallazgos no justificados en `.unslop-anything/chart.md`):
   ```powershell
   node "C:\Users\Admin\.gemini\config\skills\unslop-anything\scripts\detect.js" app src --platform universal --json; Write-Output "DETECT_EXIT=$LASTEXITCODE"
   ```
3. **Verificar wiring preservado** (`RECORD_CHECK_EXIT=0`):
   ```powershell
   node "C:\Users\Admin\.gemini\config\skills\unslop-anything\scripts\record.js" --check; Write-Output "RECORD_CHECK_EXIT=$LASTEXITCODE"
   ```
4. **Validar TypeScript y bundle Web** (luego borra `dist/` si se generó):
   ```powershell
   pnpm exec tsc --noEmit; Write-Output "TSC_EXIT=$LASTEXITCODE"
   pnpm exec expo export --platform web; Write-Output "EXPORT_EXIT=$LASTEXITCODE"
   ```
5. **Registrar visita** (cuando hagas una auditoría o tratamiento formal): guarda el reporte en `.unslop-anything/visits/<YYYY-MM-DD-HHmm>-<alcance>.md` sin sobrescribir archivos previos, incluyendo `Not checked` y `Rewritten` si cambió copy.
