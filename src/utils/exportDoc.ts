import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { ExportOptions, TranscriptSegment, TranscriptSession } from '../types';

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function countThaiAwareWords(segments: TranscriptSegment[]): number {
  const fullText = segments.map((s) => s.proofreadText || s.text).join(' ').trim();
  if (!fullText) return 0;

  try {
    const SegmenterCtor = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: 'word' }
        ) => { segment: (input: string) => Iterable<{ isWordLike?: boolean }> };
      }
    ).Segmenter;
    if (SegmenterCtor) {
      const segmenter = new SegmenterCtor('th', { granularity: 'word' });
      let count = 0;
      for (const seg of segmenter.segment(fullText)) {
        if (seg.isWordLike) count++;
      }
      return count;
    }
  } catch {
    // Fallback
  }

  return fullText.split(/\s+/).filter(Boolean).length;
}

export function resolveSegmentText(
  segment: TranscriptSegment,
  useProofread: boolean
): string {
  if (useProofread && segment.proofreadText?.trim()) {
    return segment.proofreadText.trim();
  }
  return segment.text.trim();
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(title: string): string {
  return (
    title
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .slice(0, 80) || 'transcript'
  );
}

export function exportAsTxt(
  session: TranscriptSession,
  options: ExportOptions
): void {
  const title = options.documentTitle.trim() || session.title;
  const lines: string[] = [];
  lines.push(title);
  lines.push(`Date: ${new Date(session.createdAt).toLocaleString('th-TH')}`);
  lines.push(`Duration: ${formatTimecode(session.durationSec)}`);
  lines.push('='.repeat(48));
  lines.push('');

  if (options.includeSummary && session.summary) {
    lines.push('EXECUTIVE SUMMARY');
    lines.push(session.summary.overview);
    if (session.summary.keyPoints.length > 0) {
      lines.push('');
      lines.push('Key Points:');
      session.summary.keyPoints.forEach((kp) => lines.push(`- ${kp}`));
    }
    if (session.summary.actionItems.length > 0) {
      lines.push('');
      lines.push('Action Items:');
      session.summary.actionItems.forEach((ai) => lines.push(`- [ ] ${ai}`));
    }
    lines.push('');
    lines.push('-'.repeat(48));
    lines.push('');
  }

  lines.push('TRANSCRIPT');
  lines.push('');
  for (const seg of session.segments) {
    const text = resolveSegmentText(seg, options.useProofreadText);
    const prefixParts: string[] = [];
    if (options.includeTimestamps) {
      prefixParts.push(`[${formatTimecode(seg.startTime)}]`);
    }
    if (options.includeSpeakers) {
      prefixParts.push(`${seg.speaker}:`);
    }
    const prefix = prefixParts.length > 0 ? `${prefixParts.join(' ')} ` : '';
    lines.push(`${prefix}${text}`);
  }

  // UTF-8 BOM ensures Thai characters display cleanly in Windows Notepad
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/plain;charset=utf-8',
  });
  triggerDownload(blob, `${sanitizeFileName(title)}.txt`);
}

export function exportAsSrt(
  session: TranscriptSession,
  options: ExportOptions
): void {
  const title = options.documentTitle.trim() || session.title;
  const blocks = session.segments.map((seg, index) => {
    const start = formatSrtTime(seg.startTime);
    const end = formatSrtTime(Math.max(seg.endTime, seg.startTime + 1));
    const text = resolveSegmentText(seg, options.useProofreadText);
    const content = options.includeSpeakers ? `${seg.speaker}: ${text}` : text;
    return `${index + 1}\r\n${start} --> ${end}\r\n${content}`;
  });
  const blob = new Blob(['\uFEFF' + blocks.join('\r\n\r\n')], {
    type: 'text/plain;charset=utf-8',
  });
  triggerDownload(blob, `${sanitizeFileName(title)}.srt`);
}

export async function exportAsDocx(
  session: TranscriptSession,
  options: ExportOptions
): Promise<void> {
  const title = options.documentTitle.trim() || session.title;
  const thaiFont = 'IBM Plex Sans Thai';

  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: title,
          bold: true,
          size: 36,
          font: thaiFont,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 240 },
      border: {
        bottom: {
          color: 'CBD5E1',
          space: 6,
          style: BorderStyle.SINGLE,
          size: 6,
        },
      },
      children: [
        new TextRun({
          text: `${new Date(session.createdAt).toLocaleString('th-TH')}  ·  ${formatTimecode(
            session.durationSec
          )}  ·  ${session.detectedLanguages.join(' / ')}`,
          size: 20,
          font: thaiFont,
          color: '64748B',
        }),
      ],
    }),
  ];

  if (options.includeSummary && session.summary) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 100 },
        children: [
          new TextRun({
            text: 'สรุปใจความสำคัญ / Executive Summary',
            bold: true,
            size: 26,
            font: thaiFont,
            color: '1E293B',
          }),
        ],
      }),
      new Paragraph({
        spacing: { after: 160, line: 320 },
        children: [
          new TextRun({
            text: session.summary.overview,
            size: 22,
            font: thaiFont,
            color: '334155',
          }),
        ],
      })
    );

    if (session.summary.keyPoints.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 80 },
          children: [
            new TextRun({
              text: 'ประเด็นสำคัญ (Key Points)',
              bold: true,
              size: 22,
              font: thaiFont,
              color: '1E293B',
            }),
          ],
        })
      );
      for (const point of session.summary.keyPoints) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60, line: 300 },
            children: [
              new TextRun({
                text: point,
                size: 22,
                font: thaiFont,
                color: '334155',
              }),
            ],
          })
        );
      }
    }

    if (session.summary.actionItems.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 80 },
          children: [
            new TextRun({
              text: 'สิ่งที่ต้องทำต่อ (Action Items)',
              bold: true,
              size: 22,
              font: thaiFont,
              color: '1E293B',
            }),
          ],
        })
      );
      for (const item of session.summary.actionItems) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60, line: 300 },
            children: [
              new TextRun({
                text: item,
                size: 22,
                font: thaiFont,
                color: '334155',
              }),
            ],
          })
        );
      }
    }
  }

  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 140 },
      children: [
        new TextRun({
          text: 'บันทึกข้อความถอดเสียง / Transcript',
          bold: true,
          size: 26,
          font: thaiFont,
          color: '1E293B',
        }),
      ],
    })
  );

  for (const seg of session.segments) {
    const runs: TextRun[] = [];
    if (options.includeTimestamps) {
      runs.push(
        new TextRun({
          text: `[${formatTimecode(seg.startTime)}] `,
          size: 20,
          font: 'JetBrains Mono',
          color: '2563EB',
        })
      );
    }
    if (options.includeSpeakers) {
      runs.push(
        new TextRun({
          text: `${seg.speaker}: `,
          bold: true,
          size: 22,
          font: thaiFont,
          color: '0F172A',
        })
      );
    }
    runs.push(
      new TextRun({
        text: resolveSegmentText(seg, options.useProofreadText),
        size: 22,
        font: thaiFont,
        color: '1E293B',
      })
    );

    children.push(
      new Paragraph({
        spacing: { after: 120, line: 340 },
        alignment: AlignmentType.LEFT,
        children: runs,
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${sanitizeFileName(title)}.docx`);
}

export async function exportAsPdf(
  elementId: string,
  title: string
): Promise<void> {
  const el = document.getElementById(elementId);
  if (!el) {
    throw new Error('Preview sheet element not found');
  }

  const canvas = await html2canvas(el, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const imgHeight = (canvas.height * usableWidth) / canvas.width;

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
  heightLeft -= pageHeight - margin * 2;

  while (heightLeft > 0) {
    position = heightLeft - imgHeight + margin;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, usableWidth, imgHeight);
    heightLeft -= pageHeight - margin * 2;
  }

  pdf.save(`${sanitizeFileName(title)}.pdf`);
}
