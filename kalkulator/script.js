// Calculator logic
// State: the number being typed, the stored number, and the pending operator.

const displayEl = document.getElementById("display");
const historyEl = document.getElementById("history");

let current = "0";   // what the user is typing right now
let stored = null;   // first operand (set when an operator is pressed)
let operator = null; // pending operator: +, -, *, /
let justEvaluated = false; // true right after pressing =

const MAX_LENGTH = 12;

function formatNumber(value) {
  if (value === "Error") return value;
  const num = Number(value);
  if (Number.isNaN(num)) return "Error";
  // Keep long numbers readable without breaking the layout
  if (Math.abs(num) >= 1e12) return num.toExponential(6);
  return String(parseFloat(num.toPrecision(MAX_LENGTH)));
}

function updateScreen() {
  displayEl.textContent = current;
  const opSymbol =
    operator === "+" ? "+" :
    operator === "-" ? "−" :
    operator === "*" ? "×" :
    operator === "/" ? "÷" : "";
  historyEl.textContent =
    stored !== null ? `${formatNumber(stored)} ${opSymbol}` : "\u00A0";
}

function inputDigit(digit) {
  if (justEvaluated) {
    // Starting a new calculation after "="
    current = "0";
    justEvaluated = false;
  }
  if (current === "Error") current = "0";
  if (current.replace("-", "").replace(".", "").length >= MAX_LENGTH) return;
  current = current === "0" ? digit : current + digit;
  updateScreen();
}

function inputDecimal() {
  if (justEvaluated) {
    current = "0";
    justEvaluated = false;
  }
  if (current === "Error") current = "0";
  if (!current.includes(".")) current += ".";
  updateScreen();
}

function calculate(a, b, op) {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/":
      if (b === 0) return "Error";
      return a / b;
    default: return b;
  }
}

function chooseOperator(op) {
  const value = Number(current);
  if (current === "Error") return;

  if (stored !== null && operator !== null && !justEvaluated) {
    // Chain calculations: 2 + 3 + should show 5
    const result = calculate(stored, value, operator);
    current = formatNumber(String(result));
    stored = Number(current);
    if (current === "Error") {
      operator = null;
      updateScreen();
      return;
    }
  } else {
    stored = value;
  }

  operator = op;
  justEvaluated = false;
  // Next digit starts a fresh number
  current = "0";
  updateScreen();
  // Show the intermediate total in the display while typing the next number
  displayEl.textContent = current;
  historyEl.textContent = `${formatNumber(stored)} ${
    op === "+" ? "+" : op === "-" ? "−" : op === "*" ? "×" : "÷"
  }`;
}

function evaluate() {
  if (stored === null || operator === null) return;
  const result = calculate(stored, Number(current), operator);
  const previous = `${formatNumber(stored)} ${
    operator === "+" ? "+" : operator === "-" ? "−" :
    operator === "*" ? "×" : "÷"
  } ${formatNumber(current)} =`;
  current = formatNumber(String(result));
  stored = null;
  operator = null;
  justEvaluated = true;
  historyEl.textContent = current === "Error" ? "\u00A0" : previous;
  displayEl.textContent = current;
}

function clearAll() {
  current = "0";
  stored = null;
  operator = null;
  justEvaluated = false;
  updateScreen();
}

function deleteLast() {
  if (justEvaluated || current === "Error") {
    clearAll();
    return;
  }
  current = current.length <= 1 || (current.length === 2 && current.startsWith("-"))
    ? "0"
    : current.slice(0, -1);
  updateScreen();
}

function applyPercent() {
  if (current === "Error") return;
  current = formatNumber(String(Number(current) / 100));
  updateScreen();
}

// --- Button clicks ---
document.querySelectorAll(".key").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.digit !== undefined && button.dataset.digit !== ".") {
      inputDigit(button.dataset.digit);
    } else if (button.dataset.digit === ".") {
      inputDecimal();
    } else if (button.dataset.operator !== undefined) {
      chooseOperator(button.dataset.operator);
    } else if (button.dataset.action !== undefined) {
      const action = button.dataset.action;
      if (action === "clear") clearAll();
      if (action === "delete") deleteLast();
      if (action === "equals") evaluate();
      if (action === "percent") applyPercent();
    }
  });
});

// --- Keyboard support ---
document.addEventListener("keydown", (event) => {
  const { key } = event;
  if (/^[0-9]$/.test(key)) {
    inputDigit(key);
  } else if (key === "." || key === ",") {
    inputDecimal();
  } else if (["+", "-", "*", "/"].includes(key)) {
    chooseOperator(key);
  } else if (key === "Enter" || key === "=") {
    event.preventDefault();
    evaluate();
  } else if (key === "Backspace") {
    deleteLast();
  } else if (key === "Escape") {
    clearAll();
  } else if (key === "%") {
    applyPercent();
  }
});
