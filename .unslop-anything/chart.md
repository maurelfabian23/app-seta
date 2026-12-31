# Chart

Stack: React Native 0.88.0 + Expo 58 (Expo Router 58) + NativeWind v4 + Supabase
Platforms: iOS, Android (Expo Go), Web (responsive 375px–1920px)
Visits: on

## Top tasks
1. Contribuyente: consultar deuda/obligaciones y reportar pago de tributos/timbres (incluso offline) desde `app/(contribuyente)/index.tsx`, `mis-obligaciones.tsx` y `crear-planilla.tsx`.
2. Administrador: conciliar pagos agrupados (con acreditación automática de excedentes a saldo a favor), emitir obligaciones, auditar contribuyentes/KYC y exportar reportes desde `app/(admin)/`.
3. Fiscal / Recaudador: verificar solvencia en sitio escaneando el Carnet QR del contribuyente y levantar actas desde `app/(fiscal)/escanear-qr.tsx`.

## Users and context
Contribuyentes de Aragua (naturales y jurídicos) pagando desde el teléfono en calle o comercio con conectividad intermitente; fiscales en inspecciones de campo con una mano; administradores conciliando pagos y reportes desde escritorio web y móvil.

## Brand
- Color: Azul nocturno SETA `#0B1120` (canvas), `#071738` (cabecera institucional), `#111827` (superficie), Dorado Aragua `#F59E0B` / `#D97706` (acción primaria y estado activo), Rojo Aragua `#C2182B` / `#EF4444` (destructivo/vencido/franja tricolor), Esmeralda `#10B981` (solvente/aprobado), Azul cielo `#38BDF8` (saldo a favor).
- Type: Tipografía del sistema en sentence case; dos pesos dominantes (`semibold` 600 para controles/etiquetas y `bold` 700 para títulos y cifras), con `tabular-nums` en montos, tasas, referencias y fechas.
- Keep: Tema oscuro institucional unificado en toda la app; franja tricolor sutil de Aragua (oro/rojo/azul) únicamente en el borde superior de `ScreenHeader` y cabeceras principales; emblema SVG oficial `SetaLogo`.
- Style: none (identidad institucional propia SETA Aragua — libro mayor fiscal oscuro).

## Accepted
- `SetaHeader` / `ScreenHeader` con `headerShown: false`: cabecera unificada multiplataforma acordada explícitamente por el propietario para mantener el botón de retorno idéntico en Web, Android e iOS sin perder el gesto nativo de Expo Router Stack.
- Tema oscuro único (`userInterfaceStyle: "dark"`): decidido explícitamente por el usuario para toda la aplicación.

## Off limits
- Lógica de negocio de RPCs transaccionales en Supabase (`aprobar_pago_transaccional`, `registrar_pago_completo`, `aplicar_credito_a_obligacion`), esquemas Zod y almacenamiento SQLite offline: no alterar flujos ni contratos de datos.
