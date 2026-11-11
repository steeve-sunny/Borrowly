FROM python:3.12-alpine
WORKDIR /site
COPY prototype/ .
EXPOSE 3000
CMD ["python3", "-m", "http.server", "3000", "--directory", "/site"]
