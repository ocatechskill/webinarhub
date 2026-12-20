// Attendance certificate PDF generator (@react-pdf/renderer, runs in-browser).
// Lazy-loaded on button click so the heavy PDF runtime never touches the
// critical bundles. A4 landscape, print-friendly.

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface CertificateInput {
  attendeeName: string;
  webinarTitle: string;
  dateLabel: string;
  durationMin: number;
  ticketCode: string;
}

export async function generateCertificatePdf(
  input: CertificateInput
): Promise<Blob> {
  // renderToBlob is a browser-build API not present in the shared type
  // exports, so we take the module loosely and guard at runtime.
  const ReactPDF: any = await import("@react-pdf/renderer");
  const { Document, Page, Text, View, StyleSheet } = ReactPDF;
  const renderToBlob: ((doc: any, opts?: any) => Promise<Blob>) | undefined =
    ReactPDF.renderToBlob;
  if (typeof renderToBlob !== "function") {
    throw new Error("PDF runtime unavailable in this browser build.");
  }

  const styles = StyleSheet.create({
    page: {
      padding: 28,
      backgroundColor: "#f8fafc",
    },
    frame: {
      borderWidth: 2,
      borderColor: "#4f46e5",
      padding: 40,
      alignItems: "center",
      backgroundColor: "#ffffff",
    },
    kicker: {
      fontSize: 11,
      letterSpacing: 4,
      color: "#4f46e5",
      marginBottom: 18,
    },
    title: {
      fontSize: 22,
      fontWeight: 700,
      color: "#0f172a",
      textAlign: "center",
      marginBottom: 26,
    },
    presented: {
      fontSize: 11,
      color: "#64748b",
      marginBottom: 6,
    },
    name: {
      fontSize: 30,
      fontWeight: 700,
      color: "#0f172a",
      marginBottom: 26,
    },
    meta: {
      fontSize: 11,
      color: "#475569",
      textAlign: "center",
      marginBottom: 30,
    },
    code: {
      fontSize: 9,
      color: "#94a3b8",
      letterSpacing: 1,
    },
  });

  const doc = (
    <Document title={`Certificate — ${input.webinarTitle}`} author="WebinarHub">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.frame}>
          <Text style={styles.kicker}>CERTIFICATE OF ATTENDANCE</Text>
          <Text style={styles.title}>{input.webinarTitle}</Text>
          <Text style={styles.presented}>This certifies that</Text>
          <Text style={styles.name}>{input.attendeeName}</Text>
          <Text style={styles.meta}>
            attended this live webinar on {input.dateLabel} · {input.durationMin} minutes
          </Text>
          <Text style={styles.code}>
            TICKET {input.ticketCode} · WEBINARHUB · $0 INFRASTRUCTURE
          </Text>
        </View>
      </Page>
    </Document>
  );

  return renderToBlob(doc as any);
}

/** Trigger a browser download of the generated certificate. */
export async function downloadCertificate(input: CertificateInput): Promise<void> {
  const blob = await generateCertificatePdf(input);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `certificate-${input.ticketCode || "webinarhub"}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}