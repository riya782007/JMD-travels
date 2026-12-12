# Convert a synthetic workbook locally

1. Open a copy in desktop Excel or LibreOffice Calc. Never upload it to a conversion site. Leave macros disabled.
2. Use one sheet at a time. Give every column a distinct heading. Check that phone values are text with their original plus signs and leading zeroes. Verify dates against the source. Formatting cannot recover digits that the spreadsheet has already discarded.
3. Save a copy as CSV UTF-8 with comma separators and double-quote text delimiters. Keep the workbook unchanged. Split files above 5 MB or 20,000 data rows.
4. Inspect the CSV in a text editor. In Import, map columns and compare the preview against the workbook before committing. Keep unknown columns as source fields.
