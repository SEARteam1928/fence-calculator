import { useEffect, useState } from "react";
import Dexie from "dexie";
import "./index.css";

type Item = {
  id: string;
  name: string;
  unit: string;
  price: number;
  perPm?: number; // для фикс-позиций отсутствует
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
    { id: "gate", name: "Ворота эконом", unit: "шт", price: 15000 },
    { id: "wicket", name: "Калитка эконом", unit: "шт", price: 5000 },
  ] as Item[],
};

type Data = typeof initialData;

// База в браузере: одна запись "main" со всем справочником
const db = new Dexie("fence-calculator");
db.version(1).stores({ state: "key" });

async function loadState(): Promise<Data> {
  const rec = await db.table("state").get("main");
  return rec ? { ...initialData, ...(rec.value as Data) } : initialData;
}

function saveState(value: Data) {
  void db.table("state").put({ key: "main", value });
}

// Числа с разделителями тысяч: 25 500 вместо 25500
const fmt = (n: number) => n.toLocaleString("ru-RU");

// Окно редактирования одного пункта
function EditModal({ item, onSave, onClose }: {
  item: Item;
  onSave: (i: Item) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(String(item.price));
  const [perPm, setPerPm] = useState(item.perPm === undefined ? "" : String(item.perPm));

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Редактирование</h3>
        <label>Название</label>
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <label>Цена, ₽ за {item.unit}</label>
        <input type="number" placeholder="0" value={price}
          onChange={(e) => setPrice(e.target.value)} />
        {item.perPm !== undefined && (
          <>
            <label>Норма на пог. метр ({item.unit})</label>
            <input type="number" placeholder="0" step="0.01" value={perPm}
              onChange={(e) => setPerPm(e.target.value)} />
          </>
        )}
        <div className="modal-actions">
          <button
            className="btn-primary"
            onClick={() => {
              const num = (s: string) => (s === "" ? 0 : +s);
              onSave({
                ...item,
                name,
                price: num(price),
                perPm: item.perPm !== undefined ? num(perPm) : undefined,
              });
              onClose();
            }}
          >
            Сохранить
          </button>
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
  const [onSet, setOnSet] = useState<Record<string, boolean>>({});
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

  const save = (updated: Item) => {
    if (!editList) return;
    setData((d) =>
      d ? { ...d, [editList]: d[editList].map((x) => (x.id === updated.id ? updated : x)) } : d
    );
  };
{/*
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
  */}
 

  const total =
    data.materials.reduce((s, m) => s + (m.perPm ?? 0) * meters * m.price, 0) +
    data.works.reduce((s, w) => s + w.price * meters, 0) +
    data.consumables.reduce((s, m) => s + (m.perPm ?? 0) * meters * m.price, 0) +
    data.fixed.filter((f) => onSet[f.id]).reduce((s, f) => s + f.price, 0);

  const row = (item: Item, list: keyof Data, extra?: React.ReactNode) => {
    const qty = item.perPm !== undefined ? item.perPm * meters : 1;
    return (
      <div className="row" key={item.id}>
        <span className="col-name">{extra}{item.name}</span>
        <span className="num">{+qty.toFixed(2)} {item.unit}</span>
        <span className="num">{fmt(item.price)} ₽</span>
        <span className="num col-sum">{fmt(Math.round(qty * item.price))} ₽</span>
        <button title="Редактировать" onClick={() => { setEditing(item); setEditList(list); }}>✏️</button>
      </div>
    );
  };

  return (
    <div className="app">
      <h2>Калькулятор забора</h2>

      <div className="panel">
        <label>Погонные метры</label>
        <input type="number" placeholder="0" value={pm} onChange={(e) => setPm(e.target.value)} />
      </div>

      <div className="panel">
        <h3>Материалы</h3>
        {data.materials.map((m) => row(m, "materials"))}
      </div>

      <div className="panel">
        <h3>Работа</h3>
        {data.works.map((w) => row(w, "works"))}
      </div>

      <div className="panel">
        <h3>Расходники</h3>
        {data.consumables.map((c) => row(c, "consumables"))}
      </div>

      <div className="panel">
        <h3>Ворота и калитка</h3>
        {data.fixed.map((f) =>
          row(f, "fixed", (
            <input
              type="checkbox"
              checked={!!onSet[f.id]}
              onChange={() => setOnSet({ ...onSet, [f.id]: !onSet[f.id] })}
            />
          ))
        )}
      </div>


{/* <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button onClick={exportJson}>⬇️ Экспорт</button>
        <label style={{ cursor: "pointer" }}>
          ⬆️ Импорт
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
*/}
     

      <div className="panel">
        <p className="total"><b>Итого: {fmt(total)} ₽</b></p>
      </div>

      {editing && <EditModal item={editing} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
}
