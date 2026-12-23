/**
 * Zero-dependency pure JavaScript PDF 1.4 generator for ABSU Attendance Order.
 * Generates genuine downloadable .pdf files offline with embedded JPEG photo & signature.
 */
(function () {
  function sanitizeText(str) {
    if (str == null) return "";
    return String(str)
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function wrapLines(text, maxChars) {
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
    const lines = [];
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if ((current + " " + word).length <= maxChars) {
        current += " " + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }

  function dataUrlToBytes(dataUrl) {
    if (!dataUrl || typeof dataUrl !== "string") return null;
    const match = dataUrl.match(/^data:image\/(jpeg|jpg);base64,(.+)$/i);
    if (!match) return null;
    const b64 = match[2];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function getJpegDimensions(bytes) {
    // Parse JPEG SOF0/SOF2 markers to retrieve real width & height
    let i = 2;
    while (i < bytes.length - 8) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width, height };
      }
      if (marker === 0xd8 || marker === 0xd9) {
        i += 2;
      } else {
        const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
    return { width: 320, height: 240 };
  }

  async function normalizeToJpegDataUrl(dataUrl, maxWidth, bgColor) {
    if (!dataUrl) return null;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.width || maxWidth));
        const w = Math.max(1, Math.round((img.width || maxWidth) * scale));
        const h = Math.max(1, Math.round((img.height || maxWidth) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = bgColor || "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function stringToBytes(str) {
    const arr = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xff;
    }
    return arr;
  }

  function concatByteArrays(arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  window.ABSU_PDF = {
    async downloadRecordPDF(record) {
      const pageW = 595.28;
      const pageH = 841.89;
      const margin = 42;
      const contentW = pageW - margin * 2;

      const photoJpgUrl = await normalizeToJpegDataUrl(record.photoDataUrl, 480, "#eef2f6");
      const sigJpgUrl = await normalizeToJpegDataUrl(record.signatureDataUrl, 480, "#ffffff");
      const photoBytes = dataUrlToBytes(photoJpgUrl);
      const sigBytes = dataUrlToBytes(sigJpgUrl);

      const ops = [];
      const pushText = (x, y, text, size, fontKey, r, g, b) => {
        ops.push(`BT`);
        ops.push(`/${fontKey} ${size} Tf`);
        ops.push(`${r} ${g} ${b} rg`);
        ops.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
        ops.push(`(${sanitizeText(text)}) Tj`);
        ops.push(`ET`);
      };
      const fillRect = (x, y, w, h, r, g, b) => {
        ops.push(`${r} ${g} ${b} rg`);
        ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
      };
      const strokeRect = (x, y, w, h, lw, r, g, b) => {
        ops.push(`${lw} w`);
        ops.push(`${r} ${g} ${b} RG`);
        ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
      };
      const drawLine = (x1, y1, x2, y2, lw, r, g, b) => {
        ops.push(`${lw} w`);
        ops.push(`${r} ${g} ${b} RG`);
        ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
      };

      // Background subtle border
      strokeRect(20, 20, pageW - 40, pageH - 40, 1, 0.78, 0.83, 0.89);

      // Header Banner (deep slate-navy matching ABSU Attendance Order theme)
      fillRect(margin, pageH - 122, contentW, 80, 0.14, 0.22, 0.31);
      // Thin accent bar at bottom of banner
      fillRect(margin, pageH - 126, contentW, 4, 0.21, 0.52, 0.44);

      pushText(margin + 20, pageH - 70, "ABIA STATE UNIVERSITY, UTURU", 16, "F2", 1, 1, 1);
      pushText(margin + 20, pageH - 89, "ATTENDANCE ORDER  |  OFFICIAL VERIFIED RECORD", 9.5, "F1", 0.84, 0.89, 0.94);

      const typeLabel =
        record.type === "lecturer"
          ? "LECTURER VERIFICATION"
          : record.type === "student"
          ? "STUDENT ATTENDANCE"
          : `${(record.repRole || "COURSE REP").toUpperCase()} ORDER`;
      pushText(margin + 20, pageH - 108, typeLabel, 9, "F2", 0.65, 0.92, 0.82);

      // Locked badge top-right inside banner
      fillRect(pageW - margin - 134, pageH - 104, 118, 30, 0.21, 0.52, 0.44);
      pushText(pageW - margin - 121, pageH - 86, "VERIFIED & LOCKED", 8, "F2", 1, 1, 1);
      pushText(pageW - margin - 121, pageH - 97, "IMMUTABLE RECORD", 6.5, "F1", 0.88, 0.97, 0.93);

      let y = pageH - 152;

      // Record ID Strip
      fillRect(margin, y - 16, contentW, 24, 0.94, 0.96, 0.98);
      strokeRect(margin, y - 16, contentW, 24, 0.6, 0.82, 0.86, 0.91);
      pushText(margin + 12, y - 7, `Record ID: ${record.id}`, 8.5, "F2", 0.14, 0.22, 0.31);
      pushText(margin + 250, y - 7, `Session: ${record.session || "N/A"}`, 8.5, "F1", 0.28, 0.34, 0.42);
      pushText(pageW - margin - 130, y - 7, `Date: ${record.date || ""}`, 8.5, "F2", 0.14, 0.22, 0.31);

      y -= 42;

      const drawSectionTitle = (title) => {
        pushText(margin, y, title.toUpperCase(), 9.5, "F2", 0.14, 0.22, 0.31);
        drawLine(margin, y - 5, margin + contentW, y - 5, 0.8, 0.21, 0.52, 0.44);
        y -= 20;
      };

      const drawFieldRow = (label, value, xOffset, maxW) => {
        const x = margin + xOffset;
        pushText(x, y, label, 8, "F2", 0.42, 0.48, 0.56);
        const lines = wrapLines(value || "—", Math.max(18, Math.floor(maxW / 4.9)));
        let ly = y - 12;
        lines.slice(0, 2).forEach((ln) => {
          pushText(x, ly, ln, 9.5, "F1", 0.12, 0.16, 0.22);
          ly -= 12;
        });
      };

      drawSectionTitle("Identity & Academic Details");
      drawFieldRow("Full Name", record.userName, 0, 240);
      drawFieldRow("Portal Email", record.userEmail, 260, 240);
      y -= 34;
      drawFieldRow("Faculty", record.faculty, 0, 240);
      drawFieldRow("Department", record.department, 260, 240);
      y -= 34;
      drawFieldRow("Level", record.level, 0, 150);
      if (record.type === "courserep") {
        drawFieldRow("Role", record.repRole || "Course Rep", 170, 160);
        drawFieldRow("Courses Logged", `${(record.courses || []).length} courses`, 340, 160);
      } else {
        drawFieldRow("Course Code", record.courseCode, 170, 120);
        drawFieldRow("Course Title", record.courseTitle, 300, 210);
      }
      y -= 36;

      if (record.type === "lecturer" && record.topic) {
        drawFieldRow("Topic / Lecture Note", record.topic, 0, contentW);
        y -= 34;
      }

      // Course Rep checklist table
      if (record.type === "courserep" && Array.isArray(record.courses)) {
        drawSectionTitle("Daily Course Attendance Checklist");
        // Table header
        fillRect(margin, y - 4, contentW, 20, 0.90, 0.93, 0.96);
        pushText(margin + 8, y + 3, "Code", 8.5, "F2", 0.14, 0.22, 0.31);
        pushText(margin + 78, y + 3, "Course Title", 8.5, "F2", 0.14, 0.22, 0.31);
        pushText(margin + 278, y + 3, "Lecturer", 8.5, "F2", 0.14, 0.22, 0.31);
        pushText(margin + 422, y + 3, "Status", 8.5, "F2", 0.14, 0.22, 0.31);
        y -= 20;

        const maxRows = Math.min(record.courses.length, 10);
        for (let i = 0; i < maxRows; i++) {
          const c = record.courses[i];
          if (i % 2 === 1) {
            fillRect(margin, y - 4, contentW, 19, 0.97, 0.98, 0.99);
          }
          strokeRect(margin, y - 4, contentW, 19, 0.4, 0.85, 0.88, 0.92);
          pushText(margin + 8, y + 2, String(c.code || "").slice(0, 11), 8.2, "F2", 0.15, 0.2, 0.26);
          pushText(margin + 78, y + 2, String(c.title || "").slice(0, 36), 8.2, "F1", 0.15, 0.2, 0.26);
          pushText(margin + 278, y + 2, String(c.lecturer || "—").slice(0, 24), 8.2, "F1", 0.25, 0.3, 0.38);
          if (c.attended) {
            pushText(margin + 422, y + 2, "ATTENDED", 8, "F2", 0.10, 0.45, 0.34);
          } else {
            pushText(margin + 422, y + 2, "NOT HELD", 8, "F2", 0.72, 0.22, 0.22);
          }
          y -= 19;
        }
        if (record.courses.length > maxRows) {
          pushText(margin + 8, y + 2, `+ ${record.courses.length - maxRows} additional course(s)`, 7.8, "F1", 0.45, 0.5, 0.58);
          y -= 16;
        }
        y -= 12;
      }

      // Geolocation Verification Section
      drawSectionTitle("Location & Biometric Verification");
      const loc = record.location || {};
      const coords =
        typeof loc.lat === "number" && typeof loc.lng === "number"
          ? `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`
          : "N/A";
      const distText =
        typeof loc.distanceMeters === "number"
          ? `${Math.round(loc.distanceMeters)} m from ABSU campus center (within ${window.ABSU_DATA.university.geofenceRadiusMeters} m radius)`
          : "Verified inside ABSU Uturu";
      drawFieldRow("Campus Geofence", "Abia State University, Uturu (PASSED)", 0, 250);
      drawFieldRow("Verified Coordinates", coords, 265, 240);
      y -= 34;
      drawFieldRow("Distance & Accuracy", distText, 0, 300);
      drawFieldRow("Verification Timestamp", record.verifiedAtFormatted || record.verifiedAt, 310, 200);
      y -= 34;
      drawFieldRow("Verification Sequence", record.verificationSequence || "GPS + Camera Scan", 0, 250);
      drawFieldRow("Integrity Hash", (record.hash || "LOCKED").slice(0, 32), 265, 240);
      y -= 38;

      // Photo + Signature boxes side by side
      const boxH = 148;
      const boxW = (contentW - 22) / 2;
      const imgBoxY = Math.max(104, y - boxH);

      // Left box: Captured Photo
      fillRect(margin, imgBoxY, boxW, boxH, 0.96, 0.97, 0.99);
      strokeRect(margin, imgBoxY, boxW, boxH, 0.7, 0.78, 0.83, 0.89);
      pushText(margin + 10, imgBoxY + boxH - 15, "VERIFIED PHOTO CAPTURE", 7.8, "F2", 0.35, 0.42, 0.50);

      // Right box: Digital Signature
      const sigBoxX = margin + boxW + 22;
      fillRect(sigBoxX, imgBoxY, boxW, boxH, 1, 1, 1);
      strokeRect(sigBoxX, imgBoxY, boxW, boxH, 0.7, 0.78, 0.83, 0.89);
      pushText(sigBoxX + 10, imgBoxY + boxH - 15, "DIGITAL SIGNATURE", 7.8, "F2", 0.35, 0.42, 0.50);

      // Place images respecting aspect ratio
      if (photoBytes) {
        const pd = getJpegDimensions(photoBytes);
        const maxIW = boxW - 20;
        const maxIH = boxH - 32;
        const scale = Math.min(maxIW / pd.width, maxIH / pd.height);
        const drawW = pd.width * scale;
        const drawH = pd.height * scale;
        const ix = margin + (boxW - drawW) / 2;
        const iy = imgBoxY + 10 + (maxIH - drawH) / 2;
        ops.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${ix.toFixed(2)} ${iy.toFixed(2)} cm /ImPhoto Do Q`);
      } else {
        pushText(margin + 46, imgBoxY + 64, "[Photo verified at submission]", 8.5, "F1", 0.55, 0.6, 0.66);
      }

      if (sigBytes) {
        const sd = getJpegDimensions(sigBytes);
        const maxSW = boxW - 24;
        const maxSH = boxH - 36;
        const scale = Math.min(maxSW / sd.width, maxSH / sd.height);
        const drawW = sd.width * scale;
        const drawH = sd.height * scale;
        const sx = sigBoxX + (boxW - drawW) / 2;
        const sy = imgBoxY + 12 + (maxSH - drawH) / 2;
        ops.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${sx.toFixed(2)} ${sy.toFixed(2)} cm /ImSig Do Q`);
      } else {
        pushText(sigBoxX + 58, imgBoxY + 64, "[No signature image]", 8.5, "F1", 0.55, 0.6, 0.66);
      }

      // Footer
      drawLine(margin, 66, margin + contentW, 66, 0.6, 0.78, 0.83, 0.89);
      pushText(
        margin,
        52,
        "This document is a locked, immutable record generated by ABSU Attendance Order (Abia State University, Uturu).",
        7.4,
        "F1",
        0.42,
        0.48,
        0.56
      );
      pushText(
        margin,
        39,
        `Downloaded: ${new Date().toLocaleString()}   |   No alterations permitted after verification.`,
        7.2,
        "F1",
        0.48,
        0.54,
        0.62
      );

      // Assemble PDF 1.4 binary objects
      const contentStream = ops.join("\n");
      const contentBytes = stringToBytes(contentStream);

      const objects = [];
      const addObj = (bodyBytes) => {
        objects.push(bodyBytes);
        return objects.length; // 1-indexed object number
      };

      const catalogId = addObj(stringToBytes("<< /Type /Catalog /Pages 2 0 R >>"));
      const pagesId = addObj(stringToBytes("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));

      // Reserve slots for page, fonts, content, optional images
      const pageObjIdx = objects.length;
      objects.push(null); // 3 0 R
      const f1Id = addObj(stringToBytes("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"));
      const f2Id = addObj(stringToBytes("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"));

      let photoId = null;
      let sigId = null;
      if (photoBytes) {
        const pd = getJpegDimensions(photoBytes);
        const header = stringToBytes(
          `<< /Type /XObject /Subtype /Image /Width ${pd.width} /Height ${pd.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${photoBytes.length} >>\nstream\n`
        );
        const footer = stringToBytes("\nendstream");
        photoId = addObj(concatByteArrays([header, photoBytes, footer]));
      }
      if (sigBytes) {
        const sd = getJpegDimensions(sigBytes);
        const header = stringToBytes(
          `<< /Type /XObject /Subtype /Image /Width ${sd.width} /Height ${sd.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${sigBytes.length} >>\nstream\n`
        );
        const footer = stringToBytes("\nendstream");
        sigId = addObj(concatByteArrays([header, sigBytes, footer]));
      }

      const contentHeader = stringToBytes(`<< /Length ${contentBytes.length} >>\nstream\n`);
      const contentFooter = stringToBytes("\nendstream");
      const contentId = addObj(concatByteArrays([contentHeader, contentBytes, contentFooter]));

      const xobjEntries = [];
      if (photoId) xobjEntries.push(`/ImPhoto ${photoId} 0 R`);
      if (sigId) xobjEntries.push(`/ImSig ${sigId} 0 R`);
      const xobjDict = xobjEntries.length ? `/XObject << ${xobjEntries.join(" ")} >>` : "";

      objects[pageObjIdx] = stringToBytes(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> ${xobjDict} >> /Contents ${contentId} 0 R >>`
      );

      // Build final PDF bytes with xref table
      const chunks = [stringToBytes("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
      let offset = chunks[0].length;
      const offsets = [0];

      for (let i = 0; i < objects.length; i++) {
        offsets.push(offset);
        const objStart = stringToBytes(`${i + 1} 0 obj\n`);
        const objEnd = stringToBytes("\nendobj\n");
        chunks.push(objStart, objects[i], objEnd);
        offset += objStart.length + objects[i].length + objEnd.length;
      }

      const xrefOffset = offset;
      let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i <= objects.length; i++) {
        xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
      }
      xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
      chunks.push(stringToBytes(xref));

      const pdfBytes = concatByteArrays(chunks);
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const safeCourse = String(record.courseCode || record.repRole || "record")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .slice(0, 24);
      const filename = `ABSU_Attendance_${record.type}_${safeCourse}_${record.date || "log"}.pdf`;

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return filename;
    },
  };
})();
