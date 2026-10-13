# Dictation pause fix

Baseline: 553ec2f. User preference: finish automatically after a 3-second pause.

The hook previously replaced the current utterance on every result and only retained older text when the native recognizer ended. Android continuous recognition can emit several final utterances without ending; this lost earlier items. Its finish timer also used changes in transcription text as a proxy for silence.

Changes:
- Append finalized utterances; replace only the live interim segment. Empty results do not erase the transcript.
- Use speech-start/end and final-result events for the automatic finish deadline.
- Shopping dictation waits approximately 3 seconds after speech ends/finalizes. Resumed speech cancels the pending deadline.
- Native no-speech/time-out cycles preserve accumulated text and restart listening without indefinitely extending an already scheduled finish.
- Preserve cancellation and stale-result protection. Show processing status during extraction and update Arabic/English instructions.

Validation: TypeScript and lint pass; all 166 repository tests pass, including six new actual-hook tests with simulated speech events and time. Native speech behavior has not yet been verified with a rebuilt APK; install a new build before evaluating the fix on the phone. Check three or more items separated by 1–2 second pauses, a pause followed by continued speech, and a final 3-second pause. Verify each item's quantity after saving. No device data was changed.
