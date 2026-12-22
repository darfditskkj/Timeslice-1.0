export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export function createHttpError(status, message) {
  return new HttpError(status, message);
}

export function translateYtDlpError(stderr, platformLabel = 'a plataforma') {
  const msg = String(stderr || '').toLowerCase();
  if (msg.includes('sign in to confirm') || msg.includes('not a bot')) {
    return `${platformLabel} solicitou verificação anti-robô para o IP deste servidor. Configure cookies do servidor ou tente outro link.`;
  }
  if (msg.includes('login required') || msg.includes('empty media response') || msg.includes('cookies')) {
    return `${platformLabel} exigiu login ou bloqueou o acesso anônimo a este conteúdo. Verifique se o link é público.`;
  }
  if (msg.includes('private') || msg.includes('protected')) {
    return `Este vídeo ou publicação de ${platformLabel} é privado ou restrito.`;
  }
  if (msg.includes('unavailable') || msg.includes('does not exist') || msg.includes('not found') || msg.includes('404')) {
    return `Publicação não encontrada ou indisponível em ${platformLabel}.`;
  }
  if (msg.includes('no video could be found') || msg.includes('no video formats found') || msg.includes('there is no video')) {
    return `Nenhum vídeo foi encontrado neste link de ${platformLabel}.`;
  }
  if (msg.includes('age') && msg.includes('restrict')) {
    return `Este conteúdo de ${platformLabel} possui restrição de idade e requer autenticação.`;
  }
  if (msg.includes('rate-limit') || msg.includes('too many requests') || msg.includes('429')) {
    return `${platformLabel} limitou temporariamente as requisições deste servidor. Tente novamente em alguns minutos.`;
  }
  if (msg.includes('geo') || msg.includes('country')) {
    return 'Este vídeo está bloqueado na região do servidor.';
  }
  if (msg.includes('file is larger than max-filesize') || msg.includes('max-filesize')) {
    return 'O arquivo excede o limite máximo permitido pelo servidor.';
  }
  if (msg.includes('does not pass filter') && msg.includes('duration')) {
    return 'Este vídeo ultrapassa a duração máxima permitida pelo servidor.';
  }
  if (msg.includes('does not pass filter') && msg.includes('is_live')) {
    return 'Transmissões ao vivo não são suportadas. Aguarde o término da live.';
  }
  if (msg.includes('unavailable fragment') || (msg.includes('fragment') && msg.includes('failed'))) {
    return 'A conexão falhou ao baixar um trecho completo do vídeo. Tente novamente.';
  }
  if (msg.includes('timed out') || msg.includes('timeout')) {
    return `Tempo esgotado ao acessar ${platformLabel}. Tente novamente.`;
  }
  if (msg.includes('ffprobe') || msg.includes('ffmpeg') || msg.includes('postprocess')) {
    return 'Não foi possível converter ou juntar as faixas de áudio e vídeo deste arquivo.';
  }
  if (msg.includes('requested format is not available')) {
    return 'A qualidade ou formato selecionado não está disponível para este link. Tente "Máxima" ou outro formato.';
  }
  return `Não foi possível processar este link de ${platformLabel}. Confirme se ele é público e contém mídia válida.`;
}
