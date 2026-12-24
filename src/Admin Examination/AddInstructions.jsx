import React, { useRef, useState, useEffect } from "react";

const AddInstructions = () => {
  const editorRef = useRef(null);
  const [htmlContent, setHtmlContent] = useState("");

  /* ================= BASIC COMMAND ================= */
  const execCmd = (command, value = null) => {
    document.execCommand(command, false, value);
  };

  const handleInput = () => {
    setHtmlContent(editorRef.current.innerHTML);
  };

  /* ================= LINK ================= */
  const addLink = () => {
    const url = prompt("Enter URL:");
    if (url) execCmd("createLink", url);
  };

  /* ================= IMAGE ================= */
  const addImage = () => {
    const url = prompt("Enter Image URL:");
    if (url) execCmd("insertImage", url);
  };

  /* ================= IMAGE RESIZE ================= */
 /* ================= CLEAN WORD PASTE ================= */
useEffect(() => {
  const editor = editorRef.current;

  const handlePaste = (e) => {
    e.preventDefault();

    const text = e.clipboardData.getData("text/html") ||
                 e.clipboardData.getData("text/plain");

    let cleaned = text;

    // Remove MS Word specific tags
    cleaned = cleaned.replace(/<!--[\s\S]*?-->/gi, "");
    cleaned = cleaned.replace(/<\/?o:[^>]*>/gi, "");
    cleaned = cleaned.replace(/<\/?w:[^>]*>/gi, "");
    cleaned = cleaned.replace(/<\/?xml[^>]*>/gi, "");

    // Remove inline styles
    cleaned = cleaned.replace(/ style="[^"]*"/gi, "");

    // Remove class attributes
    cleaned = cleaned.replace(/ class="[^"]*"/gi, "");

    // Remove font tags
    cleaned = cleaned.replace(/<\/?font[^>]*>/gi, "");

    document.execCommand("insertHTML", false, cleaned);
  };

  editor.addEventListener("paste", handlePaste);
  return () => editor.removeEventListener("paste", handlePaste);
}, []);
useEffect(() => {
  const editor = editorRef.current;

  const fixTables = () => {
    const tables = editor.getElementsByTagName("table");

    for (let table of tables) {
      table.style.borderCollapse = "collapse";
      table.style.width = "100%";

      const cells = table.getElementsByTagName("td");
      for (let cell of cells) {
        cell.style.border = "1px solid black";
        cell.style.padding = "6px";
      }
    }
  };

  editor.addEventListener("input", fixTables);
  return () => editor.removeEventListener("input", fixTables);
}, []);


  /* ================= REMOVE EXTRA SPACE ================= */
  const removeExtraSpacing = () => {
    const cleaned = editorRef.current.innerHTML
      .replace(/<p><br><\/p>/g, "")
      .replace(/<div><br><\/div>/g, "")
      .replace(/(\s*<br>\s*){2,}/g, "<br>");

    editorRef.current.innerHTML = cleaned;
    setHtmlContent(cleaned);
  };

  /* ================= SAVE ================= */
  const handleSave = () => {
    const content = editorRef.current.innerHTML;
    setHtmlContent(content);
    alert("Instructions Saved Successfully ✅");
  };

  /* ================= AI GENERATE ================= */
  const generateAIInstructions = () => {
    const template = `
      <h2 style="text-align:center;">Examination Instructions</h2>

    <p><strong>1. General Guidelines:</strong></p>
    <ul>
      <li>Read all questions carefully before attempting.</li>
      <li>Ensure your roll number is correctly written on the answer sheet.</li>
      <li>Use blue or black ink pen only.</li>
    </ul>

    <p><strong>2. Duration:</strong></p>
    <p>The duration of the examination is <strong>3 Hours</strong>.</p>

    <p><strong>3. Question Pattern:</strong></p>
    <ul>
      <li>Attempt all compulsory questions.</li>
      <li>Internal choices are provided where applicable.</li>
    </ul>

    <p><strong>4. Use of Calculator:</strong></p>
    <p>Only non-programmable calculators are allowed.</p>

    <p><strong>5. Academic Integrity:</strong></p>
    <ul>
      <li>Any unfair means will result in disqualification.</li>
      <li>Electronic devices are strictly prohibited.</li>
    </ul>

    <p><strong>6. Submission:</strong></p>
    <p>Submit your answer sheet before leaving the examination hall.</p>
    `;
    editorRef.current.innerHTML = template;
    setHtmlContent(template);
  };

  /* ================= TABLE CREATE ================= */
const insertTable = () => {
  const rows = prompt("Number of rows:", 2);
  const cols = prompt("Number of columns:", 2);

  if (!rows || !cols) return;

  let table = `
    <table style="width:100%; border-collapse: collapse; margin:10px 0;">
  `;

  for (let i = 0; i < rows; i++) {
    table += "<tr>";
    for (let j = 0; j < cols; j++) {
      table += "<td style='border:1px solid black; padding:8px;'>Cell</td>";
    }
    table += "</tr>";
  }

  table += "</table><br/>";

  execCmd("insertHTML", table);
};


  /* ================= TABLE BORDER ================= */
  const setTableBorder = () => {
    const border = prompt("Enter Border Size (px):", 1);
    const tables = editorRef.current.getElementsByTagName("table");
    for (let t of tables) {
      t.setAttribute("border", border);
    }
  };
  const applyHeading = (tag) => {
  document.execCommand("formatBlock", false, tag);
};

/* ================= TEXT ALIGNMENT ================= */
const alignText = (type) => {
  document.execCommand(type, false, null);
};

/* ================= TABLE ALIGNMENT ================= */
const setTableAlignment = () => {
  const align = prompt("Enter table alignment (left, center, right):", "center");
  const tables = editorRef.current.getElementsByTagName("table");

  for (let t of tables) {
    t.style.marginLeft = "";
    t.style.marginRight = "";

    if (align === "center") {
      t.style.marginLeft = "auto";
      t.style.marginRight = "auto";
    } else if (align === "right") {
      t.style.marginLeft = "auto";
      t.style.marginRight = "0";
    } else {
      t.style.marginLeft = "0";
      t.style.marginRight = "auto";
    }
  }
};



  /* ================= TABLE MARGIN ================= */
  const setTableMargin = () => {
    const margin = prompt("Enter Margin (e.g., 20px):", "10px");
    const tables = editorRef.current.getElementsByTagName("table");
    for (let t of tables) {
      t.style.margin = margin;
    }
  };

  /* ================= TABLE CELL PADDING ================= */
  const setCellPadding = () => {
    const padding = prompt("Enter Cell Padding (e.g., 10px):", "8px");
    const cells = editorRef.current.getElementsByTagName("td");
    for (let c of cells) {
      c.style.padding = padding;
    }
  };

  /* ================= PRINT ================= */
  const handlePrint = () => {
    const content = editorRef.current.innerHTML;

    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.width = "0";
    iframe.style.height = "0";
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`
      <html>
        <head>
          <style>
            @page { size: A4; margin: 20mm; }
            body { font-family: Arial; }
           table {
  width: 100%;
  border-collapse: collapse;
}

td, th {
  border: 1px solid black;
  padding: 8px;
}

          </style>
        </head>
        <body>${content}</body>
      </html>
    `);
    doc.close();
    iframe.contentWindow.print();

    setTimeout(() => document.body.removeChild(iframe), 1000);
  };

  /* ================= CTRL+P ================= */
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey && e.key === "p") {
        e.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  /* ================= UI ================= */
  return (
    <div className="container mt-3">
      <div className="card">
        <div className="card-header">
          <h5>Examination Instructions Editor</h5>
        </div>

        {/* TOOLBAR */}
        <div className="p-2 border-bottom d-flex flex-wrap gap-2 bg-light">

          <button className="btn btn-sm btn-outline-dark" onClick={() => execCmd("bold")}><b>B</b></button>
          <button className="btn btn-sm btn-outline-dark" onClick={() => execCmd("italic")}><i>I</i></button>
          <button className="btn btn-sm btn-outline-dark" onClick={() => execCmd("underline")}><u>U</u></button>
          <select
  className="form-select form-select-sm w-auto"
  onChange={(e) => applyHeading(e.target.value)}
  defaultValue=""
>
  <option value="" disabled>Text Size</option>
  <option value="p">Paragraph</option>
  <option value="h1">H1 - Large</option>
  <option value="h2">H2</option>
  <option value="h3">H3</option>
  <option value="h4">H4</option>
  <option value="h5">H5</option>
  <option value="h6">H6 - Small</option>
</select>
{/* TEXT ALIGNMENT */}
<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("justifyLeft")}>Left</button>
<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("justifyCenter")}>Center</button>
<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("justifyRight")}>Right</button>
<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("justifyFull")}>Justify</button>

<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("indent")}>Indent</button>
<button className="btn btn-sm btn-outline-dark" onClick={() => alignText("outdent")}>Outdent</button>


          <button className="btn btn-sm btn-outline-dark" onClick={() => execCmd("insertUnorderedList")}>• List</button>
          <button className="btn btn-sm btn-outline-dark" onClick={() => execCmd("insertOrderedList")}>1. List</button>

          <button className="btn btn-sm btn-outline-dark" onClick={addLink}>Link</button>
          <button className="btn btn-sm btn-outline-dark" onClick={addImage}>Image</button>

          {/* TABLE OPTIONS */}
          <button className="btn btn-sm btn-secondary" onClick={insertTable}>Insert Table</button>
          <button className="btn btn-sm btn-secondary" onClick={setTableBorder}>Table Border</button>
          <button className="btn btn-sm btn-secondary" onClick={setTableMargin}>Table Margin</button>
          <button className="btn btn-sm btn-secondary" onClick={setCellPadding}>Cell Padding</button>

          <button className="btn btn-sm btn-warning" onClick={removeExtraSpacing}>Remove Space</button>
          <button className="btn btn-sm btn-primary" onClick={handleSave}>Save</button>
          <button className="btn btn-sm btn-info" onClick={generateAIInstructions}>🤖 AI</button>

          <button className="btn btn-sm btn-success ms-auto" onClick={handlePrint}>Print</button>
        </div>

        {/* EDITOR */}
        <div
          ref={editorRef}
          contentEditable
          className="p-3"
          style={{
            minHeight: "400px",
            border: "1px solid #ddd",
            outline: "none"
          }}
          onInput={handleInput}
        ></div>
      </div>
    </div>
  );
};

export default AddInstructions;
