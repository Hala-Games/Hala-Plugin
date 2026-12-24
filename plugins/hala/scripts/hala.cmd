@echo off
rem As the script `hala` beside this one, for Windows. `$PATH:` keeps `where` out of the
rem current folder, which can be any project.
for %%N in (hala.exe hala.cmd) do (
  for /f "delims=" %%P in ('where "$PATH:%%N" 2^>nul') do (
    call "%%P" %*
    goto :done
  )
)
rem Not `hala.mjs`: Node cannot reach the Credential Manager.
echo hala is not installed. See https://hub.halagames.com/library/connect 1>&2
exit /b 127
:done
exit /b %errorlevel%
