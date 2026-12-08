import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from 'recharts';
import {
  Package,
  Tags,
  Warehouse,
  Banknote,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertTriangle,
  XCircle,
  ArrowLeftRight,
  RotateCcw,
} from 'lucide-react';
import { useWmsData } from '../contexts/WmsDataContext';
import { PRODUCT_TYPE_LABELS, TRANSACTION_TYPE_LABELS, TRANSFER_STATUS_LABELS } from '../types/wms';
import { formatCurrency, formatNumber, formatTimestamp, toDateInputValue } from '../utils/formatters';
import { NavRoute } from '../layouts/AppLayout';

interface DashboardPageProps {
  onNavigate: (route: NavRoute) => void;
}

const CHART_COLORS = ['#1e3a8a', '#0f766e', '#d97706', '#475569', '#0369a1', '#dc2626'];

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const {
    loading,
    products,
    categories,
    accessibleWarehouses,
    inventory,
    transactions,
    transfers,
    settings,
  } = useWmsData();

  const [warehouseFilter, setWarehouseFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toDateInputValue(d);
  });
  const [endDate, setEndDate] = useState(() => toDateInputValue(new Date()));

  const productMap = useMemo(() => {
    const map = new Map<string, (typeof products)[number]>();
    products.forEach((p) => map.set(p.productId, p));
    return map;
  }, [products]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.categoryId, c.categoryName));
    return map;
  }, [categories]);

  const warehouseMap = useMemo(() => {
    const map = new Map<string, string>();
    accessibleWarehouses.forEach((w) => map.set(w.warehouseId, w.warehouseName));
    return map;
  }, [accessibleWarehouses]);

  // Filtered Inventory
  const filteredInventory = useMemo(() => {
    return inventory.filter((inv) => {
      if (warehouseFilter !== 'ALL' && inv.warehouseId !== warehouseFilter) return false;
      const prod = productMap.get(inv.productId);
      if (categoryFilter !== 'ALL' && prod?.categoryId !== categoryFilter) return false;
      return true;
    });
  }, [inventory, warehouseFilter, categoryFilter, productMap]);

  // Filtered Transactions
  const filteredTransactions = useMemo(() => {
    const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
    const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;

    return transactions.filter((tx) => {
      if (warehouseFilter !== 'ALL' && tx.warehouseId !== warehouseFilter) return false;
      const prod = productMap.get(tx.productId);
      if (categoryFilter !== 'ALL' && prod?.categoryId !== categoryFilter) return false;
      const txMs = tx.createdAt?.toMillis() || 0;
      if (txMs && (txMs < startMs || txMs > endMs)) return false;
      return true;
    });
  }, [transactions, warehouseFilter, categoryFilter, startDate, endDate, productMap]);

  // Aggregate per-product-per-warehouse stock balances
  const warehouseProductStock = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        warehouseId: string;
        quantity: number;
        availableQuantity: number;
        minimumStock: number;
      }
    >();

    filteredInventory.forEach((inv) => {
      const key = `${inv.productId}__${inv.warehouseId}`;
      const existing = map.get(key);
      const prod = productMap.get(inv.productId);
      const minStock = inv.minimumStock ?? prod?.minimumStock ?? 0;
      if (existing) {
        existing.quantity += inv.quantity;
        existing.availableQuantity += inv.availableQuantity;
      } else {
        map.set(key, {
          productId: inv.productId,
          warehouseId: inv.warehouseId,
          quantity: inv.quantity,
          availableQuantity: inv.availableQuantity,
          minimumStock: minStock,
        });
      }
    });
    return Array.from(map.values());
  }, [filteredInventory, productMap]);

  // 9 Real-time KPI Metrics
  const kpis = useMemo(() => {
    const activeProducts = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (categoryFilter !== 'ALL' && p.categoryId !== categoryFilter) return false;
      return true;
    });

    const totalStockValue = filteredInventory.reduce((sum, inv) => {
      const prod = productMap.get(inv.productId);
      return sum + inv.quantity * (prod?.costPrice || 0);
    }, 0);

    const stockInCount = filteredTransactions.filter(
      (t) => t.transactionType === 'STOCK_IN'
    ).length;
    const stockOutCount = filteredTransactions.filter(
      (t) => t.transactionType === 'STOCK_OUT'
    ).length;

    const lowStockItems = warehouseProductStock.filter(
      (s) => s.availableQuantity > 0 && s.availableQuantity <= s.minimumStock
    );
    const outOfStockItems = warehouseProductStock.filter((s) => s.availableQuantity <= 0);

    const activeTransfers = transfers.filter(
      (tr) =>
        (tr.status === 'Pending' || tr.status === 'Approved' || tr.status === 'In Transit') &&
        (warehouseFilter === 'ALL' ||
          tr.sourceWarehouseId === warehouseFilter ||
          tr.destinationWarehouseId === warehouseFilter)
    ).length;

    return {
      totalProducts: activeProducts.length,
      totalCategories: categories.filter((c) => c.status === 'active').length,
      totalWarehouses: accessibleWarehouses.filter((w) => w.status === 'active').length,
      totalStockValue,
      stockInCount,
      stockOutCount,
      lowStockItems,
      outOfStockItems,
      activeTransfers,
    };
  }, [
    products,
    categories,
    accessibleWarehouses,
    filteredInventory,
    filteredTransactions,
    warehouseProductStock,
    transfers,
    categoryFilter,
    warehouseFilter,
    productMap,
  ]);

  // Chart 1: Daily Stock In vs Stock Out
  const dailyMovementData = useMemo(() => {
    const map = new Map<string, { date: string; stockIn: number; stockOut: number }>();
    filteredTransactions.forEach((tx) => {
      if (!tx.createdAt) return;
      const d = tx.createdAt.toDate();
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = map.get(key) || { date: key, stockIn: 0, stockOut: 0 };
      entry.stockIn += Number(tx.quantityIn || 0);
      entry.stockOut += Number(tx.quantityOut || 0);
      map.set(key, entry);
    });
    return Array.from(map.values()).reverse().slice(-14);
  }, [filteredTransactions]);

  // Chart 2: Stock Quantity by Warehouse
  const stockByWarehouseData = useMemo(() => {
    return accessibleWarehouses.map((wh) => {
      const qty = filteredInventory
        .filter((inv) => inv.warehouseId === wh.warehouseId)
        .reduce((s, inv) => s + inv.quantity, 0);
      return {
        name: wh.warehouseName,
        quantity: qty,
      };
    });
  }, [accessibleWarehouses, filteredInventory]);

  // Chart 3: Product Types by Count
  const productTypeData = useMemo(() => {
    const counts = new Map<string, number>();
    products
      .filter((p) => p.status === 'active')
      .forEach((p) => {
        const label = PRODUCT_TYPE_LABELS[p.productType] || p.productType;
        counts.set(label, (counts.get(label) || 0) + 1);
      });
    return Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
  }, [products]);

  // Chart 4: Inventory Value by Category
  const valueByCategoryData = useMemo(() => {
    const map = new Map<string, number>();
    filteredInventory.forEach((inv) => {
      const prod = productMap.get(inv.productId);
      const catName = prod ? categoryMap.get(prod.categoryId) || 'ไม่ระบุหมวดหมู่' : 'ไม่ระบุหมวดหมู่';
      const val = inv.quantity * (prod?.costPrice || 0);
      map.set(catName, (map.get(catName) || 0) + val);
    });
    return Array.from(map.entries()).map(([name, value]) => ({
      name,
      value: Math.round(value),
    }));
  }, [filteredInventory, productMap, categoryMap]);

  // Chart 5: Raw Material Consumption Trend
  const rawMaterialTrendData = useMemo(() => {
    const map = new Map<string, { date: string; used: number }>();
    filteredTransactions.forEach((tx) => {
      if (tx.transactionType !== 'STOCK_OUT' || !tx.createdAt) return;
      const prod = productMap.get(tx.productId);
      if (prod?.productType !== 'Raw Material') return;
      const d = tx.createdAt.toDate();
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      const cur = map.get(key) || { date: key, used: 0 };
      cur.used += Number(tx.quantityOut || 0);
      map.set(key, cur);
    });
    return Array.from(map.values()).reverse().slice(-14);
  }, [filteredTransactions, productMap]);

  const recentTransfers = useMemo(() => {
    return transfers
      .filter(
        (tr) =>
          warehouseFilter === 'ALL' ||
          tr.sourceWarehouseId === warehouseFilter ||
          tr.destinationWarehouseId === warehouseFilter
      )
      .slice(0, 6);
  }, [transfers, warehouseFilter]);

  const resetFilters = () => {
    setWarehouseFilter('ALL');
    setCategoryFilter('ALL');
    const d = new Date();
    d.setDate(d.getDate() - 30);
    setStartDate(toDateInputValue(d));
    setEndDate(toDateInputValue(new Date()));
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[160px] flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1">คลังสินค้า</label>
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
          >
            <option value="ALL">ทุกคลังสินค้าที่ได้รับสิทธิ์</option>
            {accessibleWarehouses.map((wh) => (
              <option key={wh.warehouseId} value={wh.warehouseId}>
                {wh.warehouseName} ({wh.warehouseCode})
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[160px] flex-1">
          <label className="block text-xs font-medium text-slate-600 mb-1">หมวดหมู่สินค้า</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
          >
            <option value="ALL">ทุกหมวดหมู่</option>
            {categories.map((cat) => (
              <option key={cat.categoryId} value={cat.categoryId}>
                {cat.categoryName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">ตั้งแต่วันที่</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">ถึงวันที่</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono"
          />
        </div>

        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          ล้างตัวกรอง
        </button>
      </div>

      {/* 9 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          label="จำนวนสินค้าทั้งหมด"
          value={formatNumber(kpis.totalProducts)}
          unit="รายการ"
          icon={Package}
          tone="navy"
          onClick={() => onNavigate('products')}
        />
        <KpiCard
          label="จำนวนประเภท / หมวดหมู่สินค้า"
          value={formatNumber(kpis.totalCategories)}
          unit="หมวดหมู่"
          icon={Tags}
          tone="slate"
          onClick={() => onNavigate('categories')}
        />
        <KpiCard
          label="จำนวนคลังสินค้า"
          value={formatNumber(kpis.totalWarehouses)}
          unit="คลัง"
          icon={Warehouse}
          tone="navy"
          onClick={() => onNavigate('warehouses')}
        />
        <KpiCard
          label="มูลค่าสินค้าคงเหลือ"
          value={formatCurrency(kpis.totalStockValue, settings.currency)}
          unit="ราคาทุนรวม"
          icon={Banknote}
          tone="green"
          onClick={() => onNavigate('reports')}
        />
        <KpiCard
          label="จำนวนรายการรับเข้าสินค้า"
          value={formatNumber(kpis.stockInCount)}
          unit="ธุรกรรมในช่วงวันที่"
          icon={ArrowDownToLine}
          tone="green"
          onClick={() => onNavigate('stock-in')}
        />
        <KpiCard
          label="จำนวนรายการเบิกสินค้าออก"
          value={formatNumber(kpis.stockOutCount)}
          unit="ธุรกรรมในช่วงวันที่"
          icon={ArrowUpFromLine}
          tone="navy"
          onClick={() => onNavigate('stock-out')}
        />
        <KpiCard
          label="สินค้าใกล้หมด (ต่ำกว่าขั้นต่ำ)"
          value={formatNumber(kpis.lowStockItems.length)}
          unit="รายการ/คลัง"
          icon={AlertTriangle}
          tone="amber"
          onClick={() => onNavigate('notifications')}
        />
        <KpiCard
          label="สินค้าที่หมดสต็อก"
          value={formatNumber(kpis.outOfStockItems.length)}
          unit="รายการ/คลัง"
          icon={XCircle}
          tone="red"
          onClick={() => onNavigate('notifications')}
        />
        <KpiCard
          label="รายการโอนย้ายที่กำลังดำเนินการ"
          value={formatNumber(kpis.activeTransfers)}
          unit="ใบโอนย้าย"
          icon={ArrowLeftRight}
          tone="amber"
          onClick={() => onNavigate('transfers')}
        />
      </div>

      {/* 5 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Daily Stock In & Out */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            1. ปริมาณรับสินค้าเข้าและเบิกสินค้าออกรายวัน
          </h2>
          {dailyMovementData.length === 0 ? (
            <ChartEmpty />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyMovementData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="stockIn" name="รับเข้า" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="stockOut" name="เบิกออก" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Stock Quantity by Warehouse */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            2. จำนวนสินค้าคงเหลือแยกตามคลังสินค้า
          </h2>
          {stockByWarehouseData.length === 0 ? (
            <ChartEmpty />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stockByWarehouseData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="quantity" name="ยอดคงเหลือรวม" fill="#0f766e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 3: Product Types by Count */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            3. สัดส่วนประเภทสินค้าตามจำนวนรายการ
          </h2>
          {productTypeData.length === 0 ? (
            <ChartEmpty />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={productTypeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={82}
                    label={({ name, value }) => `${name} (${value})`}
                  >
                    {productTypeData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 4: Inventory Value by Category */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            4. มูลค่าสต็อกคงเหลือตามหมวดหมู่ ({settings.currency})
          </h2>
          {valueByCategoryData.length === 0 ? (
            <ChartEmpty />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={valueByCategoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(val) => formatCurrency(Number(val) || 0, settings.currency)} />
                  <Bar dataKey="value" name="มูลค่าคงเหลือ" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 5: Raw Material Usage Trend */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 lg:col-span-2">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            5. แนวโน้มการเบิกใช้งานวัตถุดิบ (Raw Material)
          </h2>
          {rawMaterialTrendData.length === 0 ? (
            <ChartEmpty />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rawMaterialTrendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="used"
                    name="ปริมาณเบิกใช้วัตถุดิบ"
                    stroke="#d97706"
                    fill="#fef3c7"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 4 Operational Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Table 1: Recent Movements */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">สินค้าเคลื่อนไหวล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('movements')}
              className="text-xs font-medium text-blue-900 hover:underline"
            >
              ดูทั้งหมด
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">เลขที่เอกสาร</th>
                  <th className="py-2.5 px-4 font-semibold">สินค้า</th>
                  <th className="py-2.5 px-4 font-semibold">ประเภท</th>
                  <th className="py-2.5 px-4 font-semibold text-right">จำนวน</th>
                  <th className="py-2.5 px-4 font-semibold">วันเวลา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.slice(0, 6).map((tx) => (
                  <tr key={tx.transactionId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-800">{tx.documentNumber}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 truncate max-w-[160px]">
                      {tx.productName || tx.productId}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {TRANSACTION_TYPE_LABELS[tx.transactionType]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {tx.quantityIn > 0 ? (
                        <span className="text-emerald-700">+{formatNumber(tx.quantityIn)}</span>
                      ) : (
                        <span className="text-red-600">-{formatNumber(tx.quantityOut)}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 font-mono tabular-nums">
                      {formatTimestamp(tx.createdAt)}
                    </td>
                  </tr>
                ))}
                {filteredTransactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      ยังไม่มีประวัติการเคลื่อนไหวในช่วงวันที่ที่เลือก
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 2: Low Stock Items */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">รายการสินค้าใกล้หมด</h2>
            <button
              type="button"
              onClick={() => onNavigate('stock-in')}
              className="text-xs font-medium text-blue-900 hover:underline"
            >
              รับสินค้าเพิ่ม
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">สินค้า</th>
                  <th className="py-2.5 px-4 font-semibold">คลังสินค้า</th>
                  <th className="py-2.5 px-4 font-semibold text-right">คงเหลือ</th>
                  <th className="py-2.5 px-4 font-semibold text-right">ขั้นต่ำ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kpis.lowStockItems.slice(0, 6).map((item) => {
                  const prod = productMap.get(item.productId);
                  return (
                    <tr key={`${item.productId}_${item.warehouseId}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {prod?.productName || item.productId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {warehouseMap.get(item.warehouseId) || item.warehouseId}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-amber-700">
                        {formatNumber(item.availableQuantity)} {prod?.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatNumber(item.minimumStock)} {prod?.unit}
                      </td>
                    </tr>
                  );
                })}
                {kpis.lowStockItems.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      ไม่มีสินค้าใกล้หมดในขณะนี้
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 3: Out of Stock Items */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">รายการสินค้าหมดสต็อก</h2>
            <span className="text-xs font-medium text-red-700 tabular-nums">
              {kpis.outOfStockItems.length} รายการ
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">รหัสสินค้า</th>
                  <th className="py-2.5 px-4 font-semibold">สินค้า</th>
                  <th className="py-2.5 px-4 font-semibold">คลังสินค้า</th>
                  <th className="py-2.5 px-4 font-semibold text-right">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kpis.outOfStockItems.slice(0, 6).map((item) => {
                  const prod = productMap.get(item.productId);
                  return (
                    <tr key={`${item.productId}_${item.warehouseId}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {prod?.productCode || '-'}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {prod?.productName || item.productId}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {warehouseMap.get(item.warehouseId) || item.warehouseId}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-red-600">
                        หมดสต็อก (0)
                      </td>
                    </tr>
                  );
                })}
                {kpis.outOfStockItems.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      ไม่มีสินค้าหมดสต็อก
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Table 4: Recent Transfers */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">รายการโอนย้ายล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('transfers')}
              className="text-xs font-medium text-blue-900 hover:underline"
            >
              จัดการโอนย้าย
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">เลขที่ใบโอน</th>
                  <th className="py-2.5 px-4 font-semibold">ต้นทาง → ปลายทาง</th>
                  <th className="py-2.5 px-4 font-semibold text-right">รายการ</th>
                  <th className="py-2.5 px-4 font-semibold">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentTransfers.map((tr) => (
                  <tr key={tr.transferId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-slate-800">{tr.documentNumber}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      {tr.sourceWarehouseName || tr.sourceWarehouseId} →{' '}
                      {tr.destinationWarehouseName || tr.destinationWarehouseId}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {tr.items.length}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800">
                      {TRANSFER_STATUS_LABELS[tr.status]}
                    </td>
                  </tr>
                ))}
                {recentTransfers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      ยังไม่มีรายการโอนย้ายระหว่างคลัง
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  unit,
  icon: Icon,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  unit: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'navy' | 'green' | 'amber' | 'red' | 'slate';
  onClick?: () => void;
}) {
  const iconBox =
    tone === 'green'
      ? 'bg-emerald-50 text-emerald-700'
      : tone === 'amber'
        ? 'bg-amber-50 text-amber-700'
        : tone === 'red'
          ? 'bg-red-50 text-red-600'
          : tone === 'navy'
            ? 'bg-blue-50 text-blue-900'
            : 'bg-slate-100 text-slate-700';

  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-white border border-slate-200 rounded-xl p-4 text-left hover:border-slate-300 transition-colors flex items-start justify-between gap-3 w-full"
    >
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
        <p className="text-xl font-bold text-slate-900 mt-1 font-mono tabular-nums truncate">
          {value}
        </p>
        <p className="text-[11px] text-slate-500 mt-0.5">{unit}</p>
      </div>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}>
        <Icon className="w-5 h-5" />
      </div>
    </button>
  );
}

function ChartEmpty() {
  return (
    <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
      ยังไม่มีข้อมูลสำหรับแสดงกราฟในช่วงตัวกรองที่เลือก
    </div>
  );
}
