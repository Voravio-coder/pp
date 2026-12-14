import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function formatRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('id-ID').format(abs);
  return amount < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatDateId(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  if (typeof dateStr !== 'string' && !(dateStr instanceof Date)) return '-';
  const d = typeof dateStr === 'string' ? new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeId(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '-';
  if (typeof dateStr !== 'string' && !(dateStr instanceof Date)) return '-';
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function exportTableToPDF(params: {
  title: string;
  subtitle: string;
  orgName: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  summaryLines?: string[];
  filename: string;
}) {
  const doc = new jsPDF({ orientation: params.columns.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 32, 38);
  doc.text(params.orgName, 14, 16);

  doc.setFontSize(11);
  doc.setTextColor(169, 29, 34);
  doc.text(params.title, 14, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(92, 103, 112);
  doc.text(`${params.subtitle} · Dicetak ${formatDateTimeId(new Date())}`, 14, 28);

  let startY = 33;
  if (params.summaryLines && params.summaryLines.length > 0) {
    doc.setFontSize(9);
    doc.setTextColor(24, 32, 38);
    params.summaryLines.forEach((line, idx) => {
      doc.text(line, 14, startY + idx * 5);
    });
    startY += params.summaryLines.length * 5 + 4;
  }

  autoTable(doc, {
    startY,
    head: [params.columns],
    body: params.rows.map((r) => r.map((c) => String(c))),
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [24, 32, 38],
      lineColor: [228, 226, 220],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 58, 52],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [247, 246, 242],
    },
  });

  doc.save(`${params.filename}.pdf`);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportTableToExcel(params: {
  sheetName: string;
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}) {
  const headerXml = params.columns
    .map((col) => `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(col)}</Data></Cell>`)
    .join('');

  const bodyXml = params.rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          const isNum = typeof cell === 'number' && Number.isFinite(cell);
          return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(String(cell))}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
    .join('');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E3A34" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Title">
      <Font ss:Bold="1" ss:Size="12"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${escapeXml(params.sheetName.slice(0, 30))}">
    <Table>
      <Row><Cell ss:StyleID="Title"><Data ss:Type="String">${escapeXml(params.title)}</Data></Cell></Row>
      <Row>${headerXml}</Row>
      ${bodyXml}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${params.filename}.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLetterDocument(params: {
  orgName: string;
  subUnit: string;
  address: string;
  letterNumber: string;
  letterDate: string;
  subject: string;
  sender: string;
  recipient: string;
  bodyContent: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(params.orgName.toUpperCase(), 105, 18, { align: 'center' });
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(params.subUnit, 105, 24, { align: 'center' });
  doc.setFontSize(8.5);
  doc.text(params.address, 105, 29, { align: 'center' });

  doc.setDrawColor(24, 32, 38);
  doc.setLineWidth(0.7);
  doc.line(18, 33, 192, 33);
  doc.setLineWidth(0.2);
  doc.line(18, 34.5, 192, 34.5);

  doc.setFontSize(10);
  doc.text(`Nomor   : ${params.letterNumber}`, 18, 44);
  doc.text(`Tanggal : ${formatDateId(params.letterDate)}`, 140, 44);
  doc.text(`Perihal : ${params.subject}`, 18, 50);

  doc.text('Kepada Yth.', 18, 62);
  doc.setFont('helvetica', 'bold');
  doc.text(params.recipient, 18, 67);
  doc.setFont('helvetica', 'normal');

  const lines = doc.splitTextToSize(params.bodyContent || '-', 174);
  doc.text(lines, 18, 80);

  const yAfterBody = 80 + lines.length * 5.5 + 16;
  doc.text('Hormat kami,', 135, yAfterBody);
  doc.setFont('helvetica', 'bold');
  doc.text(params.sender, 135, yAfterBody + 20);

  doc.save(`surat-${params.letterNumber.replace(/[^a-zA-Z0-9-]/g, '_')}.pdf`);
}
