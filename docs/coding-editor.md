# Write, run, and recover a solution

The web app and desktop app use Monaco for all eight languages. Each question keeps a separate draft for each language.
Open the same question and language to resume. Use **Save file** on the website or **Export solution** on desktop for a separate copy.

## Edit and navigate

| Action | Shortcut |
| --- | --- |
| Indent or outdent a line or selection | Tab or Shift+Tab |
| Leave the editor with the keyboard | Press Escape, then Tab or Shift+Tab |
| Open suggestions for keywords and words in the file | Ctrl+Space |
| Accept a suggestion | Enter |
| Toggle comments | Ctrl+/ |
| Find | Ctrl+F |
| Find and replace | Ctrl+H |
| Go to a line | Ctrl+G |
| Show the next or previous error | F8 or Shift+F8 |
| Save a draft locally | Ctrl+S |
| Run examples on the website or tests on desktop | Ctrl+Enter |

Go uses tabs for indentation. The other languages use four spaces. The editor preserves existing indentation when you open a draft.

To correct a word, place the cursor inside it and press Ctrl+Space.
Select a suggestion and press Enter to replace the whole word.
For example, accepting `return` before the last letter in `retun` gives `return`.
Undo restores the original word.
When you switch languages in the same window, the editor restores the selection and scroll position for each draft.
The desktop editor also restores the selection when you return from the question tab.
After **Reset code**, use Undo to restore your text and selection. Reopening a replaced draft clears its old error markers.

The editor highlights unmatched brackets. If a compiler or runtime reports an error with a source line, the editor underlines that line.
Use **Go to line** in the results or press **F8** in the editor to read the error.
In **Online interview**, each public case shows its input, expected value and output or error.
Select **Go to line** to return to the editor. The question, language and code must still match the graded submission.
If you have an unsent interview answer, save a copy before you close the dialog.
Repeated failures at the same location share a marker when their messages match.
Editing the code clears these markers. The run still shows its original messages.

If the website cannot load Monaco, it shows a plain text field. You can still edit and save your code.
Reload the page to try Monaco again.

## Share an example with the interview coach

### Ask a follow-up on the website

If hosted coaching is available, open **Practice coach**. Sign in and enter your question under **Ask a follow-up**.
The coach receives the problem, editor language, your question and recent chat for this account.
Select **Include my code draft** to share code. Select **Include example** to share the displayed input, expected output and result.
Check the preview before you select **Ask coach**. An error message can contain part of your code.

The example follows the question from the coach. After a failure, the coach selects the first failed example.
After a pass, the coach selects successive examples. Some follow-up questions have no specific example.
If you edit the solution, run it again before you share a result.

### Share a result in an online interview

Open **Online interview** for the question. Select **Share an example result**.
Select **Use saved result** to fill in the first failed public example.
If every public example passed, the form shows the first one.
Check the input, expected value and your output. Select **Share example result** to send the report.

The coach labels this result as your report. Only a run from the interview judge can supply a verified result.
The form sends the example number, outcome, output and draft hash. It does not send the solution or private grading cases.

If the draft or example has changed, run the current solution again.
Older reports can lack the data for automatic selection. You can still enter the result yourself.

## Reproduce a failure

1. Open a failed example or test.
2. Select **Rerun this input**.
3. On the website, review the code and arguments before you confirm the run.
4. Compare the output with the expected value.
5. After you edit the solution, select **Rerun saved input** in the custom result.
6. Run the full tests before you submit.

Open the matching question and language in the editor. In **Online interview**, open a failed public case.
On the website, select **Review case 1 for rerun**. Check the arguments and your current code before you confirm.
On desktop, select **Rerun case 1 locally**. The app runs your current draft on the device.
The case number depends on your selection. The action requires an available custom runner.
If the report contains an integer that the client cannot read exactly, the action is unavailable.
Save or copy unsent interview answers before you leave the interview.

**Rerun saved input** uses the arguments from the last completed custom run with your current solution.
Both rerun buttons leave your edits in **Custom input**. On the website, confirm each run before it starts.
Canceling the confirmation leaves your arguments and previous result unchanged.
Both apps save the argument text separately for each solution, including unfinished JSON and an empty field.
On desktop, older attempts without a separate argument draft show the last custom input if it exists.

For a new case, open **Custom input**. Enter one JSON array with the function arguments in order.
For example, enter `[[2, -1, 4, 3], 2]` for the readings and the window size.
A custom run does not change your grade or complete an attempt. An input without a known answer has no expected value.
If you edit during a run, the result identifies the earlier draft.

Canceling a practice run or losing the connection keeps your draft and the last report.
If examples or desktop tests fail, open **Previous results** to compare the previous report with the new one.
If a custom run reports an error, open **Previous custom result**.
Each section keeps one earlier report on this device, including the original code when available.
The next successful run of that type clears the earlier report.
Only the latest report supplies editor diagnostics.

In **Online interview**, open **Previous results** to see the last completed report after a failed or canceled run.
You can also open it while the next run waits for the judge.
The report shows the language, draft identifier and public cases.
When the matching question is open, the report belongs to the language in your editor.
If you resume an interview without that question open, the panel shows the latest run across languages.
Each account and interview has separate results. Runs outside an interview have their own history.
Opening a report uses no additional allowance. A passing run removes the earlier report from this panel.
If an earlier report identifies the current code, select **Go to line** to inspect the reported error.
If the code or language changed, use the displayed line number with the original draft.

When you switch languages, the judge starts a separate attempt or resumes one for that language.
Your earlier draft stays in its original language.

## Runner availability

The website needs a connection to the hosted runner for examples and custom input.
When online runs are disabled, use the worked examples and the hints in **Practice coach**.
Select **Save file** to download a copy of your code.
Check the available languages in **Online interview** before you submit. The judge reports which languages are available for your account.
The desktop app uses a local sandbox for custom input. A remote workspace cannot send a custom case to the local runner.
Desktop offline mode always permits editing, saving, and export.

| Language | Website examples and custom input | Desktop local execution | Desktop offline mode |
| --- | --- | --- | --- |
| Python | Hosted microVM when available | Bundled Python in the download, Piston in source builds | Bundled Python |
| C++ | Hosted microVM when available | Piston with C++ | Edit and save |
| Go | Hosted microVM when available | Piston with Go | Edit and save |
| Java | Hosted microVM when available | Piston with Java | Edit and save |
| C# | Hosted microVM when available | Piston with C# | Edit and save |
| Rust | Hosted microVM when available | Piston with Rust | Edit and save |
| JavaScript | Hosted microVM when available | Piston with JavaScript | Edit and save |
| TypeScript | Hosted microVM when available | Piston with TypeScript | Edit and save |

A microVM is a temporary virtual machine for one execution. The website asks before sending your solution and inputs.
Desktop source builds require a configured local Piston sandbox. Existing downloads can have different capabilities from this source tree.

## Source locations

Local Piston tests linked compiler or syntax errors to the correct draft line in all eight languages.
Python, Go, Java, Rust and JavaScript also reported the source line in the runtime tests.
Piston reported a line for a failed C++ assertion.
A C# assertion can also identify the line if it reports the file and line that the compiler supplied.
The standard Piston runtimes supplied no line for uncaught C++ or C# exceptions.
Workbench ignores file names in the exception messages that these runtimes produced during the tests.
A C++ or C# directive such as `#line 2` can change the line number in an error message.
The editor omits the link when the source contains such a directive.

In [local QEMU tests](../tests/test_diagnostics.py), all eight languages identified the correct line for a compile or syntax error and a runtime failure.
For C++, the guest can locate an uncaught exception when the stack contains a line from the draft.
Other crashes can lack this information. C# uses Mono debug information.
The guest separates compiler warnings from runtime errors so that Rust can identify the panic line.
These tests used the guest filesystem with software emulation. The hosted Firecracker runner still needs the same checks.

The TypeScript compiler can remove type declarations and change line numbers.
A source map connects the generated JavaScript line to the original TypeScript line.
The virtual machine uses this map to locate errors in your draft.
For custom input on local Piston with TypeScript 5.0.3, Workbench creates a map inside the same sandbox.
It uses the map only when the two compiler outputs match apart from the map comment.
This lets the editor distinguish identical statements in different branches.

This extra step costs time and memory. Across five local runs per configuration, median run time rose from 50 to 163 ms.
Median memory use rose from 11.7 to 50.4 MB. The test used one small program.
Grading and remote Piston requests use the original compiler path.

Without a map, Piston reports the generated JavaScript line and can show the statement that failed.
Workbench links the statement if it matches a single complete line in the draft.
The compiler can add a final semicolon without breaking the link.
Another statement can compile to the same text after TypeScript removes a type assertion.
Workbench omits the link if the same words appear in order elsewhere in the draft, even across lines.
If another change prevents a match, the result shows the error without a link.

## Step through a desktop run

The desktop download includes Python. For the other seven languages, install the matching runtime in local Piston.
Piston runs your code in a sandbox. Source builds use Piston for Python too.
**Debug custom input** runs the draft once and records local variables.
The app lets you inspect that recording after execution ends.
It cannot pause a running process or change a variable during execution.

1. Enter the function arguments in **Custom input**.
2. Select **Debug custom input**.
3. Use **Step forward** or **Step back** to compare values before and after an assignment.
4. Enter a line number in **Breakpoint line**.
5. Select **Continue to breakpoint** to find the next recorded visit to that line.
6. Select **Close debugger** to return to the previous result.

For example, suppose line 3 adds 15 to a variable named `end`.
If `end` is 450 before line 3, the next step shows 465.
Use the same breakpoint again to compare different iterations of a loop.

![The offline editor highlights line 4. The local variables show end at 465 after adding 15.](media/offline-debugger.png)

This Linux test used a five-question library and a short draft to demonstrate the assignment.

Python records line events. For the other languages, the app uses Tree-sitter to find statements inside function blocks.
It adds recording calls to a temporary copy of the draft. The app skips some statements and variables.
For example, a C++ reference to a vector element can become invalid when the vector grows.
The debugger omits local references like this one.
If recording fails, use **Run custom input** to check the original draft.

The app displays at most 200 steps and 12 variables per step. The recording can occupy up to 24 KiB.
The app can shorten long values and collections. Some objects appear as `<object>`.
Piston previews outside Python can replace non-ASCII characters with `?`.
A Python exception can leave earlier steps available. A timeout can leave no recording.

Editing the draft, closing the debugger or leaving **Custom input** discards the recording.
The app saves your draft and input as usual. Debugging does not replace the previous custom result or change your grade.

### Test all eight languages locally

Install the eight runtimes in Piston at `http://127.0.0.1:2000`. Build the desktop app first.
Run this command from the project root in a shell with a graphical display.

```sh
INTERVIEW_TEST_REAL_PISTON_LANGUAGES=1 npm --prefix apps/desktop run test:debug
```

Set `INTERVIEW_DESKTOP_EXECUTABLE` to the application path to test a local package.
The [test](../apps/desktop/tests/manual/piston-debugger.spec.ts) checks line highlights, variable changes, breakpoints and the saved draft.

## Remaining debugger work

- [ ] Verify Python, C++, Go, Java, C#, Rust, JavaScript, and TypeScript in hosted microVMs.
- [ ] Verify the offline Python recording on Windows and both Mac architectures.
- [ ] Test live pause, step, variable inspection and cancellation where a runner supports these operations.
