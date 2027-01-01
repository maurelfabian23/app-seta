// src/components/PaginationBar.tsx
import React from 'react';
import { View, Text, Pressable } from 'react-native';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onChangePage: (newPage: number) => void;
  loading?: boolean;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  onChangePage,
  loading = false,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <View className="border-t border-slate-200 dark:border-slate-800 pt-3 mt-4 mb-4 flex-row items-center justify-between">
      <Pressable
        disabled={loading || page <= 1}
        onPress={() => onChangePage(page - 1)}
        accessibilityRole="button"
        accessibilityLabel="Página anterior"
        className={`min-h-[44px] px-4 rounded-xl border justify-center ${
          page <= 1 || loading
            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-45'
            : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
        }`}
        style={({ pressed }) => ({ opacity: page <= 1 || loading ? 0.45 : pressed ? 0.8 : 1 })}
      >
        <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Anterior</Text>
      </Pressable>

      <View className="items-center px-2">
        <Text className="text-slate-900 dark:text-white text-xs font-bold font-mono">
          Página {page} de {totalPages}
        </Text>
        <Text className="text-slate-600 dark:text-slate-400 text-xs">
          {start} a {end} de {total}
        </Text>
      </View>

      <Pressable
        disabled={loading || page >= totalPages}
        onPress={() => onChangePage(page + 1)}
        accessibilityRole="button"
        accessibilityLabel="Página siguiente"
        className={`min-h-[44px] px-4 rounded-xl border justify-center ${
          page >= totalPages || loading
            ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 opacity-45'
            : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
        }`}
        style={({ pressed }) => ({ opacity: page >= totalPages || loading ? 0.45 : pressed ? 0.8 : 1 })}
      >
        <Text className="text-amber-700 dark:text-amber-400 text-xs font-semibold">Siguiente</Text>
      </Pressable>
    </View>
  );
};
