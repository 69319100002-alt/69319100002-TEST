import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { QRCodeSVG } from 'qrcode.react';
import { Printer } from 'lucide-react';
import { Product } from '../types/wms';
import { formatCurrency } from '../utils/formatters';

interface BarcodeLabelProps {
  product: Product;
  factoryName?: string;
  showPrintButton?: boolean;
}

export function BarcodeSvg({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current) return;
    const safeVal = (value || '000000').trim() || '000000';
    try {
      JsBarcode(svgRef.current, safeVal, {
        format: 'CODE128',
        lineColor: '#0f172a',
        width: 1.6,
        height: 44,
        displayValue: true,
        fontSize: 11,
        font: 'JetBrains Mono, monospace',
        margin: 4,
      });
    } catch {
      // Fallback if unsupported character
      JsBarcode(svgRef.current, safeVal.replace(/[^\x20-\x7E]/g, '-') || 'CODE', {
        format: 'CODE128',
        lineColor: '#0f172a',
        width: 1.6,
        height: 44,
        displayValue: true,
        fontSize: 11,
        margin: 4,
      });
    }
  }, [value]);

  return <svg ref={svgRef} className="max-w-full h-auto" />;
}

export function BarcodeLabel({
  product,
  factoryName = 'Factory WMS',
  showPrintButton = true,
}: BarcodeLabelProps) {
  const labelRef = useRef<HTMLDivElement | null>(null);

  const handlePrintLabel = () => {
    if (!labelRef.current) return;
    const printWin = window.open('', '_blank', 'width=480,height=380');
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.write(`
      <!doctype html>
      <html lang="th">
        <head>
          <meta charset="utf-8" />
          <title>ฉลากสินค้า - ${product.productCode}</title>
          <style>
            body { font-family: sans-serif; margin: 16px; color: #0f172a; }
            .label { border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; max-width: 360px; }
            .header { font-size: 11px; color: #475569; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px; }
            .name { font-size: 15px; font-weight: 700; margin-bottom: 4px; }
            .meta { font-size: 12px; color: #334155; margin-bottom: 10px; }
            .codes { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
            @media print { body { margin: 0; } }
          </style>
        </head>
        <body>
          <div class="label">${labelRef.current.innerHTML}</div>
          <script>window.onload = function() { window.print(); window.close(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  return (
    <div className="space-y-3">
      <div
        ref={labelRef}
        className="bg-white border border-slate-300 rounded-lg p-4 max-w-sm"
      >
        <div className="header flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-200 pb-2 mb-2.5">
          <span className="font-semibold text-slate-700 truncate">{factoryName}</span>
          <span className="font-mono tabular-nums">{product.productCode}</span>
        </div>

        <p className="name text-sm font-bold text-slate-900 leading-snug mb-1">
          {product.productName}
        </p>
        <p className="meta text-xs text-slate-600 mb-3 tabular-nums">
          หน่วย: {product.unit} · ราคาทุน: {formatCurrency(product.costPrice)}
        </p>

        <div className="codes flex items-center justify-between gap-3 pt-1">
          <div className="flex-1 min-w-0 overflow-hidden">
            <BarcodeSvg value={product.barcode || product.productCode} />
          </div>
          <div className="shrink-0 p-1.5 border border-slate-200 rounded bg-white">
            <QRCodeSVG
              value={product.qrCode || product.productCode}
              size={68}
              level="M"
            />
          </div>
        </div>
      </div>

      {showPrintButton && (
        <button
          type="button"
          onClick={handlePrintLabel}
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Printer className="w-4 h-4" />
          พิมพ์ฉลากสินค้า
        </button>
      )}
    </div>
  );
}
