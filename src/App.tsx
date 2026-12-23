import { useEffect, useState } from "react";
import Dexie from "dexie";
import "./index.css";

type Item = {
  id: string;
  name: string;
  unit: string;
  price: number;
  perPm?: number; // норма на пог. метр — для авто-расчёта
  qty?: number;   // общее количество — для ручных позиций
};

const defaults = { height: 2, lagsRows: 2, postStep: 2.5 };

// Стартовые данные — используются только при первом запуске
const initialData = {
  materials: [
    { id: "sheet", name: "Профнастил С8 оцинкованный", unit: "лист", price: 850, perPm: 1.15 },
    { id: "post", name: "Столб 60×60", unit: "шт", price: 400, perPm: 1 / defaults.postStep },
    { id: "lag", name: "Прожилина 40×20", unit: "м", price: 180, perPm: defaults.lagsRows },
  ] as Item[],
  works: [{ id: "install", name: "Монтаж", unit: "пог. м", price: 500 }] as Item[],
  consumables: [
    { id: "screws", name: "Саморез по металлу", unit: "шт", price: 5, perPm: 8 },
    { id: "disc", name: "Диск отрезной 125", unit: "шт", price: 60, perPm: 0.05 },
  ] as Item[],
  fixed: [
    { id: "gate", name: "Ворота эконом", unit: "шт", price: 15000, qty: 1 },
    { id: "wicket", name: "Калитка эконом", unit: "шт", price: 5000, qty: 1 },
  ] as Item[],
};

type Data = typeof initialData;

// База в браузере: одна запись "main" со всем справочником
const db = new Dexie("fence-calculator");
db.version(1).stores({ state: "key" });

async function loadState(): Promise<Data> {
  const rec = await db.table("state").get("main");
  if (!rec) return initialData;
  const merged = { ...initialData, ...(rec.value as Data) };
  // Миграция: у старых ворот/калитки не было qty — ставим 1, чтобы они не пропали из расчёта
  merged.fixed = merged.fixed.map((f) => (f.qty === undefined ? { ...f, qty: 1 } : f));
  return merged;
}

function saveState(value: Data) {
  void db.table("state").put({ key: "main", value });
}

// Числа с разделителями тысяч: 25 500 вместо 25500
const fmt = (n: number) => n.toLocaleString("ru-RU");

// Окно редактирования / добавления одного пункта
function EditModal({ item, onSave, onClose }: {
  item: Item;
  onSave: (i: Item) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [unit, setUnit] = useState(item.unit);
  const [price, setPrice] = useState(String(item.price));
  const [auto, setAuto] = useState(item.perPm !== undefined);
  const [perPm, setPerPm] = useState(item.perPm === undefined ? "" : String(item.perPm));
  const [qty, setQty] = useState(item.qty === undefined ? "" : String(item.qty));

  const num = (s: string) => (s === "" ? 0 : +s);

  const handleSave = () => {
    onSave({
      ...item,
      name,
      unit: unit.trim() || "шт",
      price: num(price),
      perPm: auto ? num(perPm) : undefined,
      qty: auto ? undefined : num(qty),
    });
    onClose();
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{name === "" && item.name === "" ? "Новая позиция" : "Редактирование"}</h3>
        <label>Название</label>
        <input type="text" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        <label>Единица измерения</label>
        <input type="text" autoComplete="off" value={unit} onChange={(e) => setUnit(e.target.value)} />
        <label>Цена, ₽ за {unit || "…"}</label>
        <input type="number" placeholder="0" value={price}
          onChange={(e) => setPrice(e.target.value)} />
        <label className="check-label">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Считать от пог. метров
        </label>
        {auto ? (
          <>
            <label>Норма на пог. метр ({unit || "…"})</label>
            <input type="number" placeholder="0" step="0.01" value={perPm}
              onChange={(e) => setPerPm(e.target.value)} />
          </>
        ) : (
          <>
            <label>Количество ({unit || "…"})</label>
            <input type="number" placeholder="0" value={qty}
              onChange={(e) => setQty(e.target.value)} />
          </>
        )}
        <div className="modal-actions">
          <button className="btn-primary" onClick={handleSave}>Сохранить</button>
          <button onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [pm, setPm] = useState<string>("");
  const meters = pm === "" ? 0 : +pm;

  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [editList, setEditList] = useState<keyof Data | null>(null);

  // При старте — читаем из базы; первое открытие подставит initialData
  useEffect(() => {
    loadState().then(setData);
  }, []);

  // Каждое изменение данных — сразу пишем в базу
  useEffect(() => {
    if (data) saveState(data);
  }, [data]);

  if (!data) return <div className="app">Загрузка…</div>;

  // Сохранение: знакомый id — обновляем, новый — дописываем в конец
  const save = (updated: Item) => {
    if (!editList) return;
    setData((d) =>
      d ? {
        ...d,
        [editList]: d[editList].some((x) => x.id === updated.id)
          ? d[editList].map((x) => (x.id === updated.id ? updated : x))
          : [...d[editList], updated],
      } : d
    );
  };

  // Правка количества прямо в строке (для ручных позиций)
  const setQty = (list: keyof Data, id: string, qty: number) =>
    setData((d) =>
      d ? { ...d, [list]: d[list].map((x) => (x.id === id ? { ...x, qty } : x)) } : d
    );

  // Удаление позиции
  const remove = (list: keyof Data, id: string) => {
    if (confirm("Удалить позицию из справочника?"))
      setData((d) => (d ? { ...d, [list]: d[list].filter((x) => x.id !== id) } : d));
  };

  // Добавление новой позиции
  const add = (list: keyof Data) => {
    setEditing({ id: `n${Date.now().toString(36)}`, name: "", unit: "шт", price: 0 });
    setEditList(list);
  };

    const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fence-catalog.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (
        !parsed ||
        !Array.isArray(parsed.materials) ||
        !Array.isArray(parsed.works) ||
        !Array.isArray(parsed.fixed)
      ) {
        alert("Файл не похож на справочник калькулятора");
        return;
      }
      if (confirm("Заменить текущий справочник данными из файла?")) {
        setData(parsed);
      }
    } catch {
      alert("Не удалось прочитать файл: это не JSON или он повреждён");
    }
  };
  


  const qtyOf = (item: Item) =>
    item.perPm !== undefined ? item.perPm * meters : (item.qty ?? 0);

    // Штуки нельзя купить дробью: 12,4 столба = 13 столбов
    const roundQty = (item: Item, qty: number) =>
      item.unit === "шт" ? Math.ceil(qty - 0.000001) : qty;
  
    const total =
    data.materials.reduce((s, m) => s + roundQty(m, qtyOf(m)) * m.price, 0) +
    data.works.reduce((s, w) => s + roundQty(w, qtyOf(w)) * w.price, 0) +
    data.consumables.reduce((s, c) => s + roundQty(c, qtyOf(c)) * c.price, 0) +
    data.fixed.reduce((s, f) => s + roundQty(f, qtyOf(f)) * f.price, 0);


    const row = (item: Item, list: keyof Data) => {
      const qty = roundQty(item, qtyOf(item));
      return (
      <div className="row" key={item.id}>
        <div className="row-top">
          <span className="col-name">{item.name}</span>
          <div className="row-btns">
            <button title="Редактировать" onClick={() => { setEditing(item); setEditList(list); }}>✏️</button>
            <button title="Удалить" onClick={() => remove(list, item.id)}>✕</button>
          </div>
        </div>
        <div className="row-bottom">
          {item.perPm !== undefined ? (
            <span className="num">{+qty.toFixed(2)} {item.unit}</span>
          ) : (
            <input
            type="number"
            className="qty-input"
            placeholder="0"
            value={item.qty ?? ""}
            onChange={(e) => setQty(list, item.id, e.target.value === "" ? 0 : +e.target.value)}
          />
          
          )}
          <span className="num price">{fmt(item.price)} ₽</span>
          <span className="num col-sum">{fmt(Math.round(qty * item.price))} ₽</span>
        </div>
      </div>
    );
  };


  return (
    <div className="app">
      <h2>Калькулятор забора</h2>

      <div className="panel">
  <h3>Погонные метры</h3>
  <input type="number" placeholder="0" value={pm} onChange={(e) => setPm(e.target.value)} />
</div>


      <div className="panel">
        <h3>Материалы</h3>
        {data.materials.map((m) => row(m, "materials"))}
        <button className="add-btn" onClick={() => add("materials")}>+ Добавить позицию</button>
      </div>

      <div className="panel">
        <h3>Работа</h3>
        {data.works.map((w) => row(w, "works"))}
        <button className="add-btn" onClick={() => add("works")}>+ Добавить позицию</button>
      </div>

      <div className="panel">
        <h3>Расходники</h3>
        {data.consumables.map((c) => row(c, "consumables"))}
        <button className="add-btn" onClick={() => add("consumables")}>+ Добавить позицию</button>
      </div>

      <div className="panel">
        <h3>Ворота и калитка</h3>
        {data.fixed.map((f) => row(f, "fixed"))}
        <button className="add-btn" onClick={() => add("fixed")}>+ Добавить позицию</button>
      </div>

 <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button onClick={exportJson}>Экспорт</button>
        <label style={{ cursor: "pointer" }}>
          Импорт
          <input
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = ""; // позволяет выбрать тот же файл повторно
            }}
          />
        </label>
      </div>


      <div className="panel">
        <p className="total"><b>Итого: {fmt(total)} ₽</b></p>
      </div>

      {editing && <EditModal item={editing} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
}
