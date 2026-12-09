// Official PDF generator for single-session attendance registers and cross-session reports.
// Dynamically imports jsPDF + jspdf-autotable so initial page bundle stays lightweight.

async function loadPdfLibs() {
  const [jspdfMod, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const jsPDF = jspdfMod.jsPDF || jspdfMod.default;
  const autoTable = autoTableMod.default || autoTableMod.autoTable;
  if (!jsPDF || typeof autoTable !== 'function') {
    throw new Error('PDF generator failed to initialize.');
  }
  return { jsPDF, autoTable };
}

// Built-in PDF Helvetica font supports Latin-1; normalize typographic Unicode safely
function pdfText(val) {
  return String(val ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00B7/g, '|')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\xFF]/g, '');
}

function sanitizeFilename(name) {
  return String(name || 'attendqr_export')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatTimeOnly(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatDateShort(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const COLORS = {
  navy: [15, 43, 91],
  emerald: [16, 201, 111],
  ink: [15, 23, 42],
  inkSecondary: [71, 85, 105],
  muted: [100, 116, 139],
  surface: [241, 245, 251],
  zebra: [248, 250, 252],
  border: [211, 220, 236],
  ok: [21, 128, 61],
  warn: [180, 83, 9],
  white: [255, 255, 255],
};

function drawHeaderBanner(doc, documentLabel) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  doc.setFillColor(...COLORS.navy);
  doc.rect(0, 0, pageWidth, 56, 'F');

  // Subtle emerald accent bar along the bottom of header
  doc.setFillColor(...COLORS.emerald);
  doc.rect(0, 56, pageWidth, 3, 'F');

  // Wordmark: attend qr
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...COLORS.white);
  doc.text('attend', margin, 34);
  const attendWidth = doc.getTextWidth('attend');
  doc.setTextColor(...COLORS.emerald);
  doc.text('qr', margin + attendWidth + 3, 34);

  // Right-aligned official label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(pdfText(documentLabel).toUpperCase(), pageWidth - margin, 33, { align: 'right' });

  return 78;
}

function drawKpiStrip(doc, y, items) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  const totalWidth = pageWidth - margin * 2;
  const gap = 8;
  const boxWidth = (totalWidth - gap * (items.length - 1)) / items.length;
  const boxHeight = 46;

  items.forEach((item, i) => {
    const x = margin + i * (boxWidth + gap);
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.75);
    doc.roundedRect(x, y, boxWidth, boxHeight, 5, 5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.muted);
    doc.text(pdfText(item.label).toUpperCase(), x + 10, y + 15);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    const toneColor =
      item.tone === 'ok'
        ? COLORS.ok
        : item.tone === 'warn'
        ? COLORS.warn
        : COLORS.ink;
    doc.setTextColor(...toneColor);
    doc.text(pdfText(item.value), x + 10, y + 35);
  });

  return y + boxHeight + 18;
}

function drawSignatureBlock(doc, startY, teacher) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;

  let y = startY + 22;
  if (y + 72 > pageHeight - 44) {
    doc.addPage();
    y = 60;
  }

  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.75);
  doc.line(margin, y, pageWidth - margin, y);

  y += 28;
  const sigLineEnd = margin + 240;
  const dateLineStart = pageWidth - margin - 170;
  const dateLineEnd = pageWidth - margin;

  doc.setDrawColor(...COLORS.inkSecondary);
  doc.setLineWidth(0.6);
  doc.line(margin, y, sigLineEnd, y);
  doc.line(dateLineStart, y, dateLineEnd, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text('Instructor Signature', margin, y + 13);
  doc.text('Date', dateLineStart, y + 13);

  if (teacher?.name || teacher?.email) {
    const line = [teacher?.name, teacher?.email ? `(${teacher.email})` : '']
      .filter(Boolean)
      .join(' ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.inkSecondary);
    doc.text(pdfText(line), margin, y + 26);
  }
}

function drawPageFooters(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const generatedLabel = `Generated via AttendQR on ${formatDateTime(new Date().toISOString())}`;

  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 32, pageWidth - margin, pageHeight - 32);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    doc.text(pdfText(generatedLabel), margin, pageHeight - 19);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 19, {
      align: 'right',
    });
  }
}

/**
 * Generates and downloads an official A4 PDF attendance register for a single session.
 */
export async function exportSessionPdf({ session, records = [], teacher = null }) {
  if (!session) {
    throw new Error('Session details are required to export a PDF.');
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  let y = drawHeaderBanner(doc, 'Official Attendance Register');

  // Session title & course subtitle
  const courseHeading = [session.classCode, session.className].filter(Boolean).join(' - ');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.ink);
  doc.text(pdfText(session.title || courseHeading || 'Attendance Session'), margin, y);
  y += 18;

  if (courseHeading) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.navy);
    doc.text(pdfText(courseHeading), margin, y);
    y += 15;
  }

  // Metadata line
  const statusLabel =
    session.status === 'active' ? 'Open' : session.status === 'paused' ? 'Paused' : 'Closed';
  const metaParts = [
    `Date: ${formatDateTime(session.startedAt)}`,
    session.room ? `Room: ${session.room}` : '',
    `Status: ${statusLabel}`,
    session.lateAfterMinutes ? `Late after: ${session.lateAfterMinutes}m` : '',
  ].filter(Boolean);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(pdfText(metaParts.join('  |  ')), margin, y);
  y += 13;

  if (teacher?.name || teacher?.email) {
    const instructorText = [
      'Instructor:',
      teacher?.name || 'Instructor',
      teacher?.email ? `<${teacher.email}>` : '',
    ]
      .filter(Boolean)
      .join(' ');
    doc.text(pdfText(instructorText), margin, y);
    y += 14;
  } else {
    y += 4;
  }

  // Chronological order (matches CSV export)
  const chronological = [...records].sort((a, b) =>
    String(a.checkedInAt || '').localeCompare(String(b.checkedInAt || ''))
  );
  const lateCount = chronological.filter((r) => r.status === 'late').length;
  const onTimeCount = chronological.length - lateCount;
  const manualCount = chronological.filter((r) => r.method === 'manual').length;

  y = drawKpiStrip(doc, y + 6, [
    { label: 'Total Recorded', value: String(chronological.length) },
    { label: 'Present (On Time)', value: String(onTimeCount), tone: 'ok' },
    { label: 'Late', value: String(lateCount), tone: lateCount > 0 ? 'warn' : 'default' },
    { label: 'Manual Entries', value: String(manualCount) },
  ]);

  if (chronological.length === 0) {
    doc.setFillColor(...COLORS.zebra);
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 42, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No students recorded for this session yet.', pageWidth / 2, y + 25, {
      align: 'center',
    });
    y += 54;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 48 },
      head: [['#', 'Student ID', 'Full Name', 'Status', 'Method', 'Time', 'Note']],
      body: chronological.map((rec, idx) => [
        String(idx + 1),
        pdfText(rec.studentId),
        pdfText(rec.studentName),
        rec.status === 'late' ? 'Late' : 'Present',
        rec.method === 'qr' ? 'QR Scan' : 'Manual',
        formatTimeOnly(rec.checkedInAt),
        pdfText(rec.note || '-'),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
        textColor: COLORS.ink,
        lineColor: COLORS.border,
        lineWidth: 0.4,
        valign: 'middle',
      },
      headStyles: {
        fillColor: COLORS.navy,
        textColor: COLORS.white,
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      alternateRowStyles: {
        fillColor: COLORS.zebra,
      },
      columnStyles: {
        0: { cellWidth: 24, halign: 'right' },
        1: { cellWidth: 78, font: 'courier', fontStyle: 'bold' },
        2: { cellWidth: 124 },
        3: { cellWidth: 48, fontStyle: 'bold' },
        4: { cellWidth: 50 },
        5: { cellWidth: 54, font: 'courier' },
        6: { cellWidth: 'auto', textColor: COLORS.inkSecondary },
      },
      didParseCell(data) {
        if (data.section === 'body' && data.column.index === 3) {
          data.cell.styles.textColor =
            data.cell.raw === 'Late' ? COLORS.warn : COLORS.ok;
        }
      },
    });
    y = doc.lastAutoTable?.finalY || y;
  }

  drawSignatureBlock(doc, y, teacher);
  drawPageFooters(doc);

  const dateTag = String(session.startedAt || new Date().toISOString()).slice(0, 10);
  const prefix = sanitizeFilename(session.classCode || session.title || 'attendance');
  doc.save(`${prefix}_${dateTag}_Attendance.pdf`);
}

/**
 * Generates and downloads an official A4 PDF summary report across courses & students.
 */
export async function exportReportPdf({
  report,
  filters = {},
  classes = [],
  teacher = null,
}) {
  if (!report) {
    throw new Error('Report data is not loaded yet.');
  }

  const { jsPDF, autoTable } = await loadPdfLibs();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  let y = drawHeaderBanner(doc, 'Attendance Summary Report');

  const selectedCourse = filters.classId
    ? classes.find((c) => c.id === filters.classId)
    : null;
  const scopeTitle = selectedCourse
    ? `${selectedCourse.code} - ${selectedCourse.name}`
    : 'All Courses';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...COLORS.ink);
  doc.text(pdfText(`Attendance Report: ${scopeTitle}`), margin, y);
  y += 16;

  const dateScope =
    filters.from || filters.to
      ? `${filters.from || 'Start'} to ${filters.to || 'Present'}`
      : 'All Recorded Dates';

  const metaParts = [
    `Date Range: ${dateScope}`,
    teacher?.name ? `Instructor: ${teacher.name}` : '',
    teacher?.email ? `(${teacher.email})` : '',
  ].filter(Boolean);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLORS.inkSecondary);
  doc.text(pdfText(metaParts.join('  |  ')), margin, y);
  y += 14;

  const summary = report.summary || {
    totalSessions: 0,
    totalCheckIns: 0,
    uniqueStudents: 0,
    presentCount: 0,
    lateCount: 0,
    onTimeRate: 100,
    avgPerSession: 0,
  };

  y = drawKpiStrip(doc, y + 4, [
    { label: 'Sessions Held', value: String(summary.totalSessions || 0) },
    { label: 'Unique Students', value: String(summary.uniqueStudents || 0) },
    {
      label: 'On-Time Rate',
      value: summary.totalCheckIns > 0 ? `${summary.onTimeRate}%` : '-',
      tone: 'ok',
    },
    {
      label: 'Late Arrivals',
      value: String(summary.lateCount || 0),
      tone: summary.lateCount > 0 ? 'warn' : 'default',
    },
  ]);

  // Section 1: By Course
  const courses = report.courses || [];
  if (courses.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...COLORS.navy);
    doc.text('Breakdown by Course', margin, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 48 },
      head: [['Code', 'Course Title', 'Sessions', 'Students', 'Check-ins', 'On Time', 'Late', 'Avg']],
      body: courses.map((c) => [
        pdfText(c.code),
        pdfText(c.name),
        String(c.sessionCount),
        String(c.uniqueStudents),
        String(c.totalCheckIns),
        String(c.presentCount),
        String(c.lateCount),
        String(c.avgPerSession),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: { top: 5.5, right: 5.5, bottom: 5.5, left: 5.5 },
        textColor: COLORS.ink,
        lineColor: COLORS.border,
        lineWidth: 0.4,
      },
      headStyles: {
        fillColor: COLORS.navy,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: COLORS.zebra },
      columnStyles: {
        0: { cellWidth: 62, font: 'courier', fontStyle: 'bold' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 48, halign: 'right' },
        3: { cellWidth: 48, halign: 'right' },
        4: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
        5: { cellWidth: 46, halign: 'right', textColor: COLORS.ok },
        6: { cellWidth: 38, halign: 'right' },
        7: { cellWidth: 38, halign: 'right' },
      },
    });
    y = (doc.lastAutoTable?.finalY || y) + 20;
  }

  // Section 2: Student Summary
  const students = report.students || [];
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + 60 > pageHeight - 48) {
    doc.addPage();
    y = 54;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.navy);
  doc.text(`Student Attendance Summary (${students.length})`, margin, y);
  y += 8;

  if (students.length === 0) {
    doc.setFillColor(...COLORS.zebra);
    doc.setDrawColor(...COLORS.border);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 42, 5, 5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.muted);
    doc.text('No student attendance records found for this filter.', pageWidth / 2, y + 25, {
      align: 'center',
    });
    y += 54;
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 48 },
      head: [['#', 'Student ID', 'Full Name', 'Courses', 'Attended', 'Rate', 'On Time/Late', 'Last Seen']],
      body: students.map((st, idx) => [
        String(idx + 1),
        pdfText(st.studentId),
        pdfText(st.studentName),
        pdfText((st.courses || []).join(', ')),
        `${st.sessionsAttended} / ${st.totalSessions}`,
        `${st.attendanceRate}%`,
        `${st.presentCount} / ${st.lateCount}`,
        formatDateShort(st.lastCheckedInAt),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 5, right: 4.5, bottom: 5, left: 4.5 },
        textColor: COLORS.ink,
        lineColor: COLORS.border,
        lineWidth: 0.4,
      },
      headStyles: {
        fillColor: COLORS.navy,
        textColor: COLORS.white,
        fontStyle: 'bold',
      },
      alternateRowStyles: { fillColor: COLORS.zebra },
      columnStyles: {
        0: { cellWidth: 22, halign: 'right' },
        1: { cellWidth: 72, font: 'courier', fontStyle: 'bold' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 66, font: 'courier', fontSize: 7.5 },
        4: { cellWidth: 46, halign: 'right' },
        5: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 58, halign: 'center' },
        7: { cellWidth: 62, halign: 'right', textColor: COLORS.muted },
      },
    });
    y = doc.lastAutoTable?.finalY || y;
  }

  drawSignatureBlock(doc, y, teacher);
  drawPageFooters(doc);

  const dateTag = new Date().toISOString().slice(0, 10);
  const prefix = selectedCourse
    ? sanitizeFilename(selectedCourse.code)
    : 'AttendQR';
  doc.save(`${prefix}_Attendance_Report_${dateTag}.pdf`);
}
