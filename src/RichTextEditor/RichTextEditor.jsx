import React, { useMemo, useRef } from "react";
import JoditEditor from "jodit-react";

/**
 * Reusable rich text editor for exam-paper creation.
 * Requires: npm install jodit-react jodit
 */
const RichTextEditor = ({
  value,
  onChange,
  minHeight = "620px",
  readOnly = false,
  placeholder = "Start typing the question paper..."
}) => {
  const editor = useRef(null);

  const config = useMemo(
    () => ({
      readonly: readOnly,
      placeholder,
      height: minHeight,
      minHeight,
      toolbarAdaptive: false,
      toolbarSticky: true,
      toolbarStickyOffset: 0,
      spellcheck: true,
      askBeforePasteHTML: false,
      askBeforePasteFromWord: false,
      defaultActionOnPaste: "insert_clear_html",
      showCharsCounter: true,
      showWordsCounter: true,
      showXPathInStatusbar: false,
      uploader: {
        insertImageAsBase64URI: true
      },
      filebrowser: {
        ajax: {
          url: ""
        }
      },
      buttons: [
        "undo",
        "redo",
        "|",
        "bold",
        "italic",
        "underline",
        "strikethrough",
        "|",
        "superscript",
        "subscript",
        "|",
        "ul",
        "ol",
        "outdent",
        "indent",
        "|",
        "font",
        "fontsize",
        "brush",
        "paragraph",
        "|",
        "align",
        "|",
        "table",
        "link",
        "image",
        "hr",
        "|",
        "copyformat",
        "eraser",
        "|",
        "source",
        "fullsize"
      ],
      controls: {
        font: {
          list: {
            "Arial,Helvetica,sans-serif": "Arial",
            "Calibri,sans-serif": "Calibri",
            "Georgia,serif": "Georgia",
            "Times New Roman,Times,serif": "Times New Roman",
            "Courier New,Courier,monospace": "Courier New"
          }
        }
      },
      style: {
        fontFamily: "Arial, Helvetica, sans-serif",
        fontSize: "14px",
        lineHeight: "1.55"
      }
    }),
    [minHeight, placeholder, readOnly]
  );

  return (
    <div className="erp-rich-editor">
      <JoditEditor
        ref={editor}
        value={value}
        config={config}
        tabIndex={1}
        onBlur={(newContent) => onChange(newContent)}
        onChange={() => {}}
      />
    </div>
  );
};

export default RichTextEditor;
