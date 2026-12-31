---
description: Estándares permanentes de UI/UX y control unslop-anything para app-seta (SETA Aragua)
---

# Reglas de UI/UX para SETA Aragua (`app-seta`)

Aplica estas reglas en todo archivo bajo `app/` y `src/`:

1. **Identidad Dark Institutional Ledger**: conserva el canvas `#0B1120`, cabecera `#071738` con filete tricolor Aragua de `2px`, superficies `bg-slate-900` / `border-slate-800`, acento primario ámbar (`amber-600`/`amber-400`), rojo para deuda/destructivo, esmeralda para solvente/aprobado y celeste para saldo a favor. Limita el contenido y los modales a `max-w-3xl w-full mx-auto`.
2. **Tipografía limpia**: usa solo `font-semibold` y `font-bold` (nunca `font-black`), etiquetas en *Sentence case* (nunca `uppercase` con `tracking-*`), y `font-mono` para montos, fechas, códigos y referencias.
3. **Iconos y controles compartidos**: usa `SetaIcon` (SVG de trazo `1.85`) y `ActionButton` / `Pressable` en lugar de `TouchableOpacity` o emojis (`📊`, `📄`, `✏️`, `⚠️`, `✓`, `✕`). Usa `showAlert` de `@/src/utils/alert`, nunca `Alert.alert`.
4. **Listas, teclado e imágenes**:
   - No uses `.map()` dentro de `<ScrollView>`; usa `<FlatList>` con `keyboardShouldPersistTaps="handled"`.
   - Envuelve toda pantalla o `<Modal>` con `<TextInput>` en `<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>`.
   - Todo `<Image>` debe llevar `alt` y `accessibilityLabel`.
   - Evita guiones largos (`—`) y separadores decorativos en copy de UI.
5. **Skill de verificación y compatibilidad**: para cualquier cambio visual significativo, sigue `.agents/skills/seta-unslop-ui/SKILL.md`, consulta `.unslop-anything/chart.md` y verifica con `detect.js --platform universal`, `record.js --check`, `pnpm exec tsc --noEmit` y `pnpm exec expo export --platform web`. Mantén `pnpm` como gestor único y `expo-sqlite` restringido a plataformas nativas (`Platform.OS !== 'web'`).
