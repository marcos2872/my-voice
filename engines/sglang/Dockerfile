# Motor do Higgs TTS 3 (SGLang-Omni, método oficial da Boson AI).
# Só roda em GPU NVIDIA com CUDA; para CPU/AMD use o perfil audiocpp do compose.
FROM hongccc/sglang-omni:dev

ENV HF_HOME=/models/hf \
    MODEL_PATH=bosonai/higgs-tts-3-4b

RUN pip install --upgrade pip uv \
 && uv venv /opt/omni -p 3.12 \
 && uv pip install --python /opt/omni/bin/python --prerelease=allow "sglang-omni==0.2.0"

ENV PATH=/opt/omni/bin:$PATH

COPY entrypoint.sh /usr/local/bin/higgs-entrypoint
RUN chmod +x /usr/local/bin/higgs-entrypoint

EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/higgs-entrypoint"]
