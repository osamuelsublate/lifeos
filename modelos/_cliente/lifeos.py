"""O cliente da API do LifeOS para os apps (docs/reestruturacao/spec.md §6.3; onda 5.3).

Copie este arquivo para o servidor do app (Python 3.9+, só a biblioteca padrão).

O LifeOS passa ao container LIFEOS_API (http://host.docker.internal:<porta>/_lifeos/v1/) e LIFEOS_CHAVE_APP; o
compose do app precisa repassar as duas e ter extra_hosts: ["host.docker.internal:host-gateway"]. A API só responde
ao que o app pediu em "permissoes" (no lifeos-app.json) e a pessoa concedeu na tela do app > Permissões.

    from lifeos import lifeos, ErroDoLifeos
    try:
        lifeos.avisos.mandar("O backup terminou")
    except ErroDoLifeos as e:
        if e.sem_permissao:
            mostrar("Sem permissão para avisar")
        else:
            raise
"""

import json
import os
import urllib.error
import urllib.parse
import urllib.request


class ErroDoLifeos(Exception):
    def __init__(self, status, codigo, mensagem):
        super().__init__(mensagem)
        self.status = status
        self.codigo = codigo
        self.mensagem = mensagem

    @property
    def sem_permissao(self):
        """403 sem_permissao: o app não pediu, ou a pessoa não concedeu (a mensagem diz qual)."""
        return self.status == 403 and self.codigo == "sem_permissao"


class _Cliente:
    def __init__(self, base=None, chave=None):
        self.base = base if base is not None else os.environ.get("LIFEOS_API", "")
        self.chave = chave if chave is not None else os.environ.get("LIFEOS_CHAVE_APP", "")
        self.notas = _Notas(self)
        self.agenda = _Agenda(self)
        self.email = _Email(self)
        self.claude = _Claude(self)
        self.avisos = _Avisos(self)
        self.memoria = _Memoria(self)

    def pedir(self, metodo, rota, corpo=None, consulta=None, espera=120):
        if not self.base or not self.chave:
            raise ErroDoLifeos(0, "sem_api", "Faltam LIFEOS_API e LIFEOS_CHAVE_APP: o app precisa rodar pelo LifeOS.")
        base = self.base if self.base.endswith("/") else self.base + "/"
        url = urllib.parse.urljoin(base, rota)
        q = {k: v for k, v in (consulta or {}).items() if v not in (None, "")}
        if q:
            url += "?" + urllib.parse.urlencode(q)
        dados = None if corpo is None else json.dumps(corpo).encode("utf-8")
        req = urllib.request.Request(url, data=dados, method=metodo)
        req.add_header("Authorization", "Bearer " + self.chave)
        if dados is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=espera) as r:
                texto = r.read().decode("utf-8")
                return json.loads(texto) if texto else None
        except urllib.error.HTTPError as e:
            try:
                erro = json.loads(e.read().decode("utf-8")).get("erro", {})
            except Exception:
                erro = {}
            raise ErroDoLifeos(e.code, erro.get("codigo", "erro"), erro.get("mensagem", "O LifeOS respondeu %d." % e.code))
        except urllib.error.URLError as e:
            raise ErroDoLifeos(0, "sem_conexao", "O LifeOS não respondeu em %s: %s" % (self.base, e.reason))

    def permissoes(self):
        """O que o app pediu e o que está concedido."""
        return self.pedir("GET", "")


class _Notas:
    def __init__(self, c):
        self._c = c

    def listar(self, pasta=None):
        """As notas das pastas concedidas (notas:<pasta>), ou só de pasta."""
        return self._c.pedir("GET", "notas", consulta={"pasta": pasta})

    def ler(self, caminho):
        """O texto de uma nota (financas/2026-12.md)."""
        return self._c.pedir("GET", "notas/ler", consulta={"caminho": caminho})


class _Agenda:
    def __init__(self, c):
        self._c = c

    def listar(self, de=None, ate=None):
        """Os eventos entre de e ate (AAAA-MM-DD; padrão: hoje e os 7 dias seguintes)."""
        return self._c.pedir("GET", "agenda", consulta={"de": de, "ate": ate})


class _Email:
    def __init__(self, c):
        self._c = c

    def listar(self, pasta=None, q=None, pagina=None):
        return self._c.pedir("GET", "email", consulta={"pasta": pasta, "q": q, "pagina": pagina})

    def obter(self, id):
        return self._c.pedir("GET", "email/" + urllib.parse.quote(id, safe=""))

    def rascunho(self, corpo, para=None, assunto="", em_resposta_a=None):
        """Guarda um rascunho (enviar, nunca: só a pessoa envia)."""
        r = {"corpo": corpo, "assunto": assunto}
        if para:
            r["para"] = para
        if em_resposta_a:
            r["em_resposta_a"] = em_resposta_a
        return self._c.pedir("POST", "email/rascunhos", r)


class _Claude:
    def __init__(self, c):
        self._c = c

    def pedir(self, pedido, modelo=None):
        """Um pedido curto ao Claude, sem ferramentas; aparece em Atividade com a origem "app <nome>"."""
        corpo = {"pedido": pedido}
        if modelo:
            corpo["modelo"] = modelo
        return self._c.pedir("POST", "claude", corpo)

    def ver(self, execucao):
        return self._c.pedir("GET", "claude/" + urllib.parse.quote(execucao, safe=""))


class _Avisos:
    def __init__(self, c):
        self._c = c

    def mandar(self, texto):
        """Um aviso no sino do LifeOS (até 300 letras; até 20 por minuto)."""
        return self._c.pedir("POST", "avisos", {"texto": texto})


class _Memoria:
    def __init__(self, c):
        self._c = c

    def avisar(self):
        """Os dados do app mudaram: a busca da Memória reindexa o app."""
        return self._c.pedir("POST", "memoria/avisar", {})


lifeos = _Cliente()
criar_cliente = _Cliente
