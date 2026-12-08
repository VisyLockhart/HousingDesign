# npm run models 用的轉檔環境:.NET SDK(CUE4Parse 讀 Re:MakePlace 資源檔)+ KTX-Software(貼圖轉 KTX2)。
# 本機有 Windows「智慧型應用程式控制」時,.NET 程式與未簽章的執行檔會被擋,所以一律在容器裡跑(D-0008)。
FROM mcr.microsoft.com/dotnet/sdk:10.0

ARG KTX_VERSION=4.4.2
ARG KTX_SHA256=ca635ed489d8bf54fac8d7687056c651193de0740830a7738cc034adc63e3027
RUN curl -fsSL -o /tmp/ktx.deb "https://github.com/KhronosGroup/KTX-Software/releases/download/v${KTX_VERSION}/KTX-Software-${KTX_VERSION}-Linux-x86_64.deb" \
 && echo "${KTX_SHA256}  /tmp/ktx.deb" | sha256sum -c - \
 && apt-get update && apt-get install -y --no-install-recommends /tmp/ktx.deb \
 && rm -rf /var/lib/apt/lists/* /tmp/ktx.deb \
 && ktx --version

# 先還原套件,原始碼改動時不必重新下載
COPY Extract/Extract.csproj /src/
RUN dotnet restore /src/Extract.csproj
COPY Extract/ /src/
RUN dotnet publish /src/Extract.csproj -c Release -o /app --no-restore -v q -nologo

WORKDIR /work
