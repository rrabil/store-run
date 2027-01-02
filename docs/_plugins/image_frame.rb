# frozen_string_literal: true

# Puts the Docs That Work Kit's image frame around the images in the docs.
# Turn it on or off with `image_frames` in _config.yml.
#
# The build marks each image that has alt text and gives it an address (an id).
# assets/image-frame/image-frame.js then draws the frame in the browser.
# The files in assets/image-frame/ are copies from the kit. Do not edit them here:
# https://github.com/rrabil/docs-that-work-kit/tree/main/image-frame

require "cgi"

module ImageFrame
  # An HTML comment (left alone), or an <img> tag.
  COMMENT_OR_IMG = /<!--.*?-->|<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/mi
  ID = /\sid\s*=\s*["']?([^"'\s>]+)/i

  module_function

  def attribute(tag, name)
    match = tag.match(/\s#{name}\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
    match && CGI.unescapeHTML(match[1] || match[2])
  end

  # images/Main%20Screen.png -> image-main-screen
  def image_id(src)
    file = CGI.unescape(src.sub(/[?#].*\z/m, "").split("/").last.to_s)
    stem = file.sub(/\.[^.]+\z/, "").downcase.gsub(/[^a-z0-9]+/, "-").gsub(/\A-+|-+\z/, "")
    "image-#{stem.empty? ? "file" : stem}"
  end

  def mark(html)
    used = html.scan(ID).flatten
    html.gsub(COMMENT_OR_IMG) do |tag|
      next tag if tag.start_with?("<!--") || attribute(tag, "data-imf")
      next tag if attribute(tag, "alt").to_s.strip.empty?

      extra = ' data-imf="on"'
      unless tag.match?(ID)
        base = id = image_id(attribute(tag, "src").to_s)
        n = 1
        id = "#{base}-#{n += 1}" while used.include?(id)
        used << id
        extra += %( id="#{id}")
      end
      tag.sub(/\A<img/i) { |start| start + extra }
    end
  end

  # Before the site's own style sheet, so that the site can set the colors.
  def add_files(html, baseurl)
    folder = "#{baseurl}/assets/image-frame/image-frame"
    html
      .sub(/<link[^>]*rel="stylesheet"|<\/head>/i) { |m| %(<link rel="stylesheet" href="#{folder}.css">\n  #{m}) }
      .sub(/<\/body>/i) { |m| %(<script src="#{folder}.js" defer></script>\n  #{m}) }
  end
end

# Only the page's own text, so an image in the theme's header gets no frame.
Jekyll::Hooks.register [:pages, :documents], :post_convert do |page|
  next unless page.site.config["image_frames"] && page.output_ext == ".html"

  page.content = ImageFrame.mark(page.content)
end

Jekyll::Hooks.register [:pages, :documents], :post_render do |page|
  next unless page.site.config["image_frames"] && page.output_ext == ".html"
  next unless page.output.include?('data-imf="on"')

  page.output = ImageFrame.add_files(page.output, page.site.config["baseurl"])
end
