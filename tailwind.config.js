/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./hooks/**/*.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        seta: {
          dark: '#071738',         // Fondo azul nocturno institucional
          blue: '#0b224e',         // Azul oficial SETA
          'blue-light': '#1e3a8a', // Azul secundario
          'blue-soft': '#eff6ff',  // Azul cielo suave para tarjetas
          red: '#c2182b',          // Rojo Aragua
          'red-dark': '#991b1b',
          'red-soft': '#fef2f2',
          yellow: '#f59e0b',       // Oro / Amarillo Aragua
          'yellow-light': '#fef3c7',
          // Dark UI tokens
          surface: '#0d1f42',       // Tarjeta sobre fondo oscuro
          surface2: '#112257',      // Tarjeta 2° nivel
          border: '#1a3060',        // Bordes sutiles dark
          muted: '#4a6080',         // Texto secundario dark
        },
      },
    },
  },
  plugins: [],
};
