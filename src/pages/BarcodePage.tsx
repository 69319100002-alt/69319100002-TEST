import React, { useMemo, useState } from 'react';
import { Camera, QrCode, Search, ArrowDownToLine, ArrowUpFromLine, Printer } from 'lucide-react';
import { useWmsData } from '../contexts/WmsDataContext';
import { useToast } from '../contexts/ToastContext';
import { Product } from '../types/wms';
import { formatNumber } from '../utils/formatters';
import { BarcodeLabel } from '../components/BarcodeLabel';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { NavRoute } from '../layouts/AppLayout';

interface BarcodePageProps {
  onNavigate: (route: NavRoute) => void;
}

export function BarcodePage({ onNavigate }: BarcodePageProps) {
  const { products, inventory, accessibleWarehouses, settings } = useWmsData();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const warehouseMap = useMemo(() => {
    const m = new Map<string, string>();
    accessibleWarehouses.forEach((w) => m.set(w.warehouseId, w.warehouseName));
    return m;
  }, [accessibleWarehouses]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return `${p.productCode} ${p.productName} ${p.barcode} ${p.qrCode}`.toLowerCase().includes(q);
    });
  }, [products, search]);

  const handleLookup = (code: string) => {
    const clean = code.trim().toLowerCase();
    setSearch(code);
    const match = products.find(
      (p) =>
        p.productCode.toLowerCase() === clean ||
        p.barcode.toLowerCase() === clean ||
        p.qrCode.toLowerCase() === clean
    );
    if (match) {
      setSelectedProduct(match);
      showToast('success', `พบสินค้า: ${match.productName}`);
    } else {
      setSelectedProduct(null);
      showToast('error', 'ไม่พบสินค้าที่ตรงกับรหัสนี้', `รหัสที่ค้นหา: ${code}`);
    }
  };

  const handleManualForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!search.trim()) return;
    handleLookup(search);
  };

  const selectedStockRows = useMemo(() => {
    if (!selectedProduct) return [];
    return inventory.filter((i) => i.productId === selectedProduct.productId);
  }, [selectedProduct, inventory]);

  return (
    <div className="space-y-6">
      {/* Scanner & Lookup Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-blue-900" />
              ศูนย์จัดการและสแกนบาร์โค้ด / QR Code
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              สแกนด้วยกล้องมือถือ/คอมพิวเตอร์ หรือกรอกรหัสสินค้าเพื่อค้นหาและพิมพ์ฉลาก
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-900 text-white text-sm font-medium rounded-lg hover:bg-blue-950 whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              เปิดกล้องสแกน Barcode / QR
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap no-print"
            >
              <Printer className="w-4 h-4" />
              พิมพ์ฉลากทั้งหมดที่แสดง
            </button>
          </div>
        </div>

        <form onSubmit={handleManualForm} className="flex gap-2 max-w-xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="กรอกรหัสสินค้า, บาร์โค้ด หรือ QR Code ด้วยตนเอง..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-blue-900"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            ค้นหาสินค้า
          </button>
        </form>
      </div>

      {/* Highlighted Scanned Product */}
      {selectedProduct && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-mono text-blue-900 font-semibold">
                ผลการสแกน / ค้นหา: {selectedProduct.productCode}
              </p>
              <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                {selectedProduct.productName}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('stock-in')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800"
              >
                <ArrowDownToLine className="w-4 h-4" />
                ไปหน้ารับสินค้าเข้า
              </button>
              <button
                type="button"
                onClick={() => onNavigate('stock-out')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-900 text-white text-xs font-medium rounded-lg hover:bg-blue-950"
              >
                <ArrowUpFromLine className="w-4 h-4" />
                ไปหน้าเบิกสินค้าออก
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h4 className="text-xs font-bold text-slate-700 mb-2">ยอดคงเหลือแยกตามคลัง</h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-semibold">คลังสินค้า</th>
                      <th className="py-2 px-3 font-semibold text-right">คงเหลือ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedStockRows.map((inv) => (
                      <tr key={inv.inventoryId}>
                        <td className="py-2 px-3 font-medium">
                          {warehouseMap.get(inv.warehouseId) || inv.warehouseId}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                          {formatNumber(inv.quantity)} {selectedProduct.unit}
                        </td>
                      </tr>
                    ))}
                    {selectedStockRows.length === 0 && (
                      <tr>
                        <td colSpan={2} className="py-4 text-center text-slate-400">
                          ยังไม่มียอดสต็อกในคลัง
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <BarcodeLabel product={selectedProduct} factoryName={settings.factoryName} />
            </div>
          </div>
        </div>
      )}

      {/* Product Labels Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredProducts.slice(0, 24).map((prod) => (
          <div key={prod.productId} className="bg-white border border-slate-200 rounded-xl p-4">
            <BarcodeLabel product={prod} factoryName={settings.factoryName} />
          </div>
        ))}
        {filteredProducts.length === 0 && (
          <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-400">
            ไม่พบสินค้าสำหรับแสดงฉลาก
          </div>
        )}
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        title="สแกนบาร์โค้ด / QR Code สินค้า"
        onDetected={handleLookup}
        onClose={() => setScannerOpen(false)}
      />
    </div>
  );
}
