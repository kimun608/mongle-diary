@echo off
setlocal
chcp 65001 >nul
echo 몽글에서 사용할 OpenAI API 키를 이 Windows 계정에 암호화해 저장합니다.
echo 다시 저장하면 기존 키를 교체합니다. 취소하려면 아무것도 입력하지 않고 Enter를 누르세요.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command ^
  "$ErrorActionPreference='Stop'; try {" ^
  "$secret = Read-Host -Prompt 'OpenAI API 키' -AsSecureString;" ^
  "if (!$secret -or !$secret.Length) { Write-Host '변경하지 않았어요.'; exit 0 };" ^
  "$folder = Join-Path $env:USERPROFILE '.mongle';" ^
  "$encrypted = ConvertFrom-SecureString -SecureString $secret;" ^
  "[void][IO.Directory]::CreateDirectory($folder);" ^
  "[IO.File]::WriteAllText((Join-Path $folder 'openai.dpapi'), $encrypted, [Text.Encoding]::ASCII);" ^
  "Write-Host '저장했어요. 몽글이 톡을 다시 열어 주세요.'" ^
  "} catch { Write-Host '저장하지 못했어요. Windows 계정과 폴더 권한을 확인해 주세요.'; exit 1 }" ^
  "finally { if ($secret) { $secret.Dispose() } }"
pause
