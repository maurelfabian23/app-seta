// src/utils/formulaEngine.ts
// Evaluador aritmético seguro de descenso recursivo (cero eval / cero Function)

type TokenType = 'NUMBER' | 'IDENT' | 'OP' | 'LPAREN' | 'RPAREN' | 'EOF';

interface Token {
  type: TokenType;
  value: string;
}

const VALID_OPS = new Set(['+', '-', '*', '/']);

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = expression.trim();

  while (i < s.length) {
    const ch = s[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '(' || ch === '[') {
      tokens.push({ type: 'LPAREN', value: ch });
      i++;
      continue;
    }

    if (ch === ')' || ch === ']') {
      tokens.push({ type: 'RPAREN', value: ch });
      i++;
      continue;
    }

    if (VALID_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dotCount++;
        if (dotCount > 1) throw new Error(`Número inválido en la fórmula cerca de "${numStr}${s[i]}".`);
        numStr += s[i];
        i++;
      }
      if (numStr === '.') throw new Error('Punto decimal aislado no permitido en la fórmula.');
      tokens.push({ type: 'NUMBER', value: numStr });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        ident += s[i];
        i++;
      }
      tokens.push({ type: 'IDENT', value: ident });
      continue;
    }

    throw new Error(`Carácter no permitido "${ch}" en la fórmula.`);
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

const MAX_FORMULA_LENGTH = 200;
const MAX_PAREN_DEPTH = 20;

function parseAndEval(tokens: Token[], values: Record<string, number>, allowedVars?: Set<string>): number {
  let pos = 0;
  let depth = 0;

  const peek = (): Token => tokens[pos] || { type: 'EOF', value: '' };
  const consume = (): Token => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (peek().type === 'OP' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) throw new Error('División entre cero en la fórmula.');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    const tok = peek();
    if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const val = parseFactor();
      return tok.value === '-' ? -val : val;
    }
    if (tok.type === 'NUMBER') {
      consume();
      const num = parseFloat(tok.value);
      if (isNaN(num) || !isFinite(num)) throw new Error(`Número fuera de rango: ${tok.value}`);
      return num;
    }
    if (tok.type === 'IDENT') {
      consume();
      const key = tok.value;
      if (allowedVars && !allowedVars.has(key)) {
        throw new Error(`La variable "${key}" no está definida en el listado de etiquetas permitidas.`);
      }
      if (!Object.prototype.hasOwnProperty.call(values, key)) {
        throw new Error(`Falta valor numérico para la variable "${key}".`);
      }
      const val = Number(values[key]);
      if (isNaN(val) || !isFinite(val)) {
        throw new Error(`Valor inválido para la variable "${key}".`);
      }
      return val;
    }
    if (tok.type === 'LPAREN') {
      depth++;
      if (depth > MAX_PAREN_DEPTH) {
        throw new Error(`La fórmula supera el nivel máximo de paréntesis anidados (${MAX_PAREN_DEPTH}).`);
      }
      const openChar = consume().value;
      const expectedClose = openChar === '[' ? ']' : ')';
      const val = parseExpression();
      if (peek().type !== 'RPAREN' || peek().value !== expectedClose) {
        throw new Error(`Falta cierre "${expectedClose}" en la fórmula.`);
      }
      consume();
      depth--;
      return val;
    }
    throw new Error(`Expresión incompleta o inesperada cerca de "${tok.value || 'fin de fórmula'}".`);
  }

  const result = parseExpression();
  if (peek().type !== 'EOF') {
    throw new Error(`Token inesperado "${peek().value}" al final de la fórmula.`);
  }
  return result;
}

export function extractFormulaVariables(expression: string): string[] {
  try {
    if ((expression || '').trim().length > MAX_FORMULA_LENGTH) return [];
    const tokens = tokenize(expression);
    return Array.from(new Set(tokens.filter((t) => t.type === 'IDENT').map((t) => t.value)));
  } catch {
    return [];
  }
}

export function validateFormula(
  expression: string,
  allowedVars: string[]
): { valid: boolean; error?: string; variablesUsed?: string[] } {
  const trimmed = (expression || '').trim();
  if (!trimmed) return { valid: false, error: 'La expresión de fórmula no puede estar vacía.' };
  if (trimmed.length > MAX_FORMULA_LENGTH) {
    return { valid: false, error: `La fórmula supera el máximo de ${MAX_FORMULA_LENGTH} caracteres.` };
  }

  try {
    const tokens = tokenize(trimmed);
    const dummyValues: Record<string, number> = {};
    allowedVars.forEach((v) => {
      dummyValues[v] = 1;
    });
    const used = Array.from(new Set(tokens.filter((t) => t.type === 'IDENT').map((t) => t.value)));
    parseAndEval(tokens, dummyValues, new Set(allowedVars));
    return { valid: true, variablesUsed: used };
  } catch (err: any) {
    return { valid: false, error: err.message || 'Sintaxis de fórmula inválida.' };
  }
}

export function evaluateFormula(
  expression: string,
  values: Record<string, number>
): number {
  const trimmed = (expression || '').trim();
  if (!trimmed) throw new Error('La fórmula está vacía.');
  if (trimmed.length > MAX_FORMULA_LENGTH) {
    throw new Error(`La fórmula supera el máximo permitido de ${MAX_FORMULA_LENGTH} caracteres.`);
  }
  const tokens = tokenize(trimmed);
  const res = parseAndEval(tokens, values);
  if (!isFinite(res) || isNaN(res)) {
    throw new Error('El resultado de la fórmula no es un número válido.');
  }
  return Number(res.toFixed(2));
}
